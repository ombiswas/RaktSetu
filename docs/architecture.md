# RaktSetu Architecture & Engineering Design

This document describes the architectural topology, domain model, module layering, concurrency controls, and state transitions of RaktSetu.

---

## 1. System Context Diagram (C4 Level 1)

```mermaid
flowchart TD
    subgraph Users ["Actors & Transfusion Personnel"]
        HospitalUser["Hospital Staff / Clinician<br/>(Emergency Transfusion Unit)"]
        DonorUser["Voluntary Blood Donor<br/>(Dehradun Citizen)"]
        AdminUser["System Administrator<br/>(State Health Authority)"]
    end

    subgraph ClientApp ["Frontend Presentation Layer (Vercel)"]
        SPA["RaktSetu React SPA<br/>(TypeScript, Tailwind CSS, TanStack Query)"]
    end

    subgraph CoreBackend ["Core API Backend (Render)"]
        API["RaktSetu Modular Monolith<br/>(Node.js 22, Express, TypeScript)"]
        Scheduler["Background Workflow Scheduler<br/>(Lease-locked Polling Engine)"]
    end

    subgraph MLSubsystem ["Predictive ML Microservice (Hugging Face Spaces)"]
        MLService["FastAPI ML Service<br/>(Python 3.11, Scikit-learn, Isotonic Calibration)"]
    end

    subgraph DataStore ["Persistence Layer"]
        MongoDB[("MongoDB Atlas M0 Replica Set<br/>(2dsphere Spatial Indexes, Compound TTL)")]
    end

    subgraph ExternalServices ["External Infrastructure & Gateways"]
        ORS["OpenRouteService / OSRM<br/>(Isochrones & Road Travel Duration)"]
        Brevo["Brevo Transactional Gateway<br/>(Emergency Transfusion Email Alerts)"]
        WebPush["Web Push Gateway (VAPID)<br/>(Browser Push Notifications)"]
        Sentry["Sentry Error Tracking<br/>(Telemetry & Performance APM)"]
    end

    HospitalUser -->|"Creates blood requests, audits contacts"| SPA
    DonorUser -->|"Updates availability, responds to dispatches"| SPA
    AdminUser -->|"Verifies organisations, inspects logs"| SPA

    SPA -->|"HTTPS / REST / JSON with httpOnly Cookie"| API
    API <-->|"Pre-Notification Feature Vectors / Probabilities"| MLService
    API <-->|"Mongoose 8 ODM queries & atomic operations"| MongoDB
    Scheduler <-->|"Polls active workflows & advances batches"| MongoDB

    API -->|"Driving duration queries (with Haversine fallback)"| ORS
    API -->|"Transactional dispatch emails"| Brevo
    API -->|"W3C Push API messages"| WebPush
    API -.->|"Exception capturing"| Sentry
    SPA -.->|"Frontend performance & errors"| Sentry
```

---

## 2. Module Layering & Clean Architecture

RaktSetu strictly enforces **SOLID** principles, Dependency Injection (IoC), and Layered Architectural Decoupling:

```
routes -> controller -> service -> repository -> model
```

Controllers only parse, validate inputs via Zod, and serialize responses. Application services coordinate business flows. Repositories are the **only** code that accesses Mongoose models. All domain rules (ABO/Rh compatibility, eligibility, scoring formulas, state transitions) are implemented as **pure functions with zero I/O**.

```mermaid
flowchart TD
    subgraph HTTP ["1. HTTP Ingestion Layer"]
        Routes["Router Definition<br/>(e.g., blood-request.routes.ts)"]
        AuthMid["Authentication Middleware<br/>(JWT Bearer & Cookie Verification)"]
        ZodMid["Validation Middleware<br/>(Zod Input Parsing & Sanitization)"]
    end

    subgraph Presentation ["2. Presentation Controller Layer"]
        Controller["Controller<br/>(e.g., BloodRequestController)<br/>• Extracts typed DTOs<br/>• Maps Domain Results to HTTP 200/201/409"]
    end

    subgraph Application ["3. Application Service Layer"]
        Service["Application Service<br/>(e.g., MatchingEngineService, NotificationService)<br/>• Coordinates orchestrations & transactions<br/>• Depends strictly on Ports (Interfaces)"]
    end

    subgraph PureDomain ["4. Pure Domain Logic (Zero I/O, Exhaustively Tested)"]
        Compatibility["ABO/Rh Compatibility Matrix<br/>(isBloodCompatible)"]
        Eligibility["Medical Deferral Rules<br/>(evaluateEligibility)"]
        StateTransitions["Request State Machine<br/>(canTransition, transitionRequest)"]
        RankingFormulas["Candidate Scoring & Tie-Breaking<br/>(scoreCandidate)"]
        LedgerMath["Stock Math & Non-Negative Ledger<br/>(computeBalanceAfter)"]
    end

    subgraph Ports ["5. Domain Ports (Abstract Interfaces)"]
        PredictorPort["ResponsePredictorPort"]
        RoutingPort["RoutingProviderPort"]
        EventBusPort["EventBusPort"]
        EmailPort["EmailSenderPort"]
    end

    subgraph Persistence ["6. Persistence Repository Layer"]
        Repo["Repository<br/>(e.g., BloodRequestRepository, DonorRepository)<br/>• Only layer importing Mongoose<br/>• Encapsulates $geoWithin, atomic $inc, $push"]
        Models[("Mongoose Models<br/>(Schema, 2dsphere Indexes, TTL)")]
    end

    subgraph Adapters ["7. Infrastructure Adapters (Injected via container.ts)"]
        HttpML["HttpResponsePredictorAdapter"]
        ORSAdapter["OpenRouteServiceAdapter"]
        BrevoAdapter["BrevoEmailAdapter"]
        EventBus["InMemoryEventBusAdapter"]
    end

    Routes --> AuthMid --> ZodMid --> Controller
    Controller --> Service
    Service --> PureDomain
    Service --> Ports
    Service --> Repo
    Ports <|.. Adapters
    Repo --> Models
```

---

## 3. Emergency Request Lifecycle State Machine

Requests undergo strict, unidirectional state transitions. Invalid transitions throw an immutable domain error (`InvalidStateTransitionError`).

```mermaid
stateDiagram-v2
    [*] --> created: Hospital submits requisition

    created --> matching: Matching engine initiated
    created --> cancelled: Clinician cancels requisition

    matching --> notifying: Initial candidate batch dispatched (Radius: 5 km)
    matching --> cancelled: Clinician cancels during matching

    notifying --> notifying: Periodic lease tick expands radius (5 -> 10 -> 20 km)
    notifying --> partially_fulfilled: Donor accepts unit (1 <= unitsConfirmed < unitsNeeded)
    notifying --> fulfilled: Donor accepts final required unit (unitsConfirmed == unitsNeeded)
    notifying --> expired: Time neededBy passes with 0 units confirmed
    notifying --> cancelled: Clinician cancels request

    partially_fulfilled --> notifying: Further batches dispatched to cover remaining units
    partially_fulfilled --> fulfilled: Additional donor accepts final required unit
    partially_fulfilled --> expired: Time neededBy passes with unitsConfirmed < unitsNeeded
    partially_fulfilled --> cancelled: Clinician cancels unfulfilled units

    fulfilled --> [*]: Request completed. Contact details unlocked for hospital
    cancelled --> [*]: Request terminated. Unused notifications revoked
    expired --> [*]: Request timed out. Notifications marked expired
```

---

## 4. End-to-End Emergency Matching & Dispatch Sequence

This sequence highlights the **Two-Stage Medical Compatibility Guard**, **Calibrated ML Ranking**, **Atomic Unit Locking**, and **Privacy Contact Reveal**.

```mermaid
sequenceDiagram
    autonumber
    actor Hospital as Hospital Clinician
    participant Controller as BloodRequestController
    participant Engine as MatchingEngineService
    participant DonorRepo as DonorRepository
    participant Predictor as ResponsePredictorAdapter
    participant ML as ML Service (FastAPI)
    participant NotifSvc as NotificationWorkflowService
    actor Donor as Voluntary Donor
    participant Audit as AuditLogRepository

    Hospital->>Controller: POST /api/blood-requests (Idempotency-Key: uuid)
    Controller->>Engine: matchAndNotify(requestId)
    
    Note over Engine,DonorRepo: Stage 1: Hard Medical Eligibility & Geospatial Filtering
    Engine->>DonorRepo: findCandidatesInRadius(bloodGroup, coords, radiusKm=5)
    DonorRepo-->>Engine: Raw candidates within 5km

    Note over Engine: Pure Domain Second-Guard Check: verifies age, weight, deferral window, quiet hours
    Engine->>Engine: filterEligibleDonors(candidates, eligibilityPolicy)

    Note over Engine,ML: Stage 2: Pre-Notification Feature Building & Calibrated Inference
    Engine->>Predictor: predictBatch(features: [distance, daysSinceDonation, pastResponseRate, ...])
    Predictor->>ML: POST /v1/predict/response (Header: X-Internal-Key)
    ML-->>Predictor: Calibrated probabilities p in [0.01, 0.99]
    Predictor-->>Engine: Predicted probabilities array

    Note over Engine: Pure Domain Scoring: Score = 0.6 * p + 0.4 * (1 - dist / maxDist)
    Engine->>Engine: rankCandidates(scoredCandidates)

    Note over Engine,NotifSvc: Stage 3: Top-K Batch Dispatch
    Engine->>NotifSvc: dispatchBatch(requestId, batchNo=1, topCandidates=5)
    NotifSvc-->>Donor: Send In-App Notification & Push Alert

    Note over Donor,NotifSvc: Stage 4: Atomic Donor Acceptance (Concurrency Protected)
    Donor->>NotifSvc: POST /api/notifications/:id/respond (response: "accepted")
    
    critical Atomic Unit Allocation
        NotifSvc->>NotifSvc: Atomically increment unitsConfirmed if unitsConfirmed < unitsNeeded
    option Capacity Available
        NotifSvc-->>Donor: HTTP 200 OK (Confirmed)
    option Race Condition / Already Full
        NotifSvc-->>Donor: HTTP 409 Conflict (Request already fulfilled)
    end

    Note over Hospital,Audit: Stage 5: Audited Contact Reveal
    Hospital->>Controller: GET /api/blood-requests/:id/revealed-contacts
    Controller->>Audit: createAuditLog(actor=hospitalId, action="DONOR_CONTACT_REVEALED", target=donorId)
    Controller-->>Hospital: HTTP 200 [{ fullName, phone, acceptedAt }]
```

---

## 5. Persistence Data Model (ER Diagram)

MongoDB collections are indexed for strict query isolation, 2dsphere proximity lookups, and TTL cleanup.

```mermaid
erDiagram
    USER ||--o| DONOR : "profile of"
    USER ||--o| HOSPITAL : "profile of"
    USER ||--o{ REFRESH_TOKEN : "owns"
    USER ||--o{ PUSH_SUBSCRIPTION : "registers"
    
    HOSPITAL ||--o{ BLOOD_REQUEST : "initiates"
    HOSPITAL ||--o{ INVENTORY_STOCK : "holds"
    HOSPITAL ||--o{ INVENTORY_LEDGER : "records"

    BLOOD_REQUEST ||--o{ NOTIFICATION : "spawns dispatches"
    DONOR ||--o{ NOTIFICATION : "receives"
    BLOOD_REQUEST ||--o{ MATCH_RUN : "logs execution"

    USER {
        ObjectId _id PK
        string email UK "Indexed, Lowercase"
        string passwordHash "Argon2id"
        string role "donor | hospital | bloodbank | admin"
        string status "active | pending | rejected | suspended"
        date createdAt
    }

    DONOR {
        ObjectId _id PK
        ObjectId userId FK "Unique Index"
        string fullName
        string phone
        string bloodGroup "Indexed: O+, O-, A+, A-, B+, B-, AB+, AB-"
        date dateOfBirth
        string sex "male | female | other"
        number weightKg
        Point location "2dsphere Index [lng, lat]"
        boolean isAvailable "Compound Index with bloodGroup"
        date lastDonationDate
        date nextEligibleAt "Indexed"
        Array donationHistory
    }

    HOSPITAL {
        ObjectId _id PK
        ObjectId userId FK "Unique Index"
        string name
        string registrationNumber
        string contactNumber
        string emergencyPhone
        string address
        Point location "2dsphere Index [lng, lat]"
        string operatingHours
    }

    BLOOD_REQUEST {
        ObjectId _id PK
        ObjectId hospitalId FK "Compound Index with status"
        string bloodGroup "Indexed"
        string component "whole_blood | prbc"
        number unitsNeeded
        number unitsConfirmed
        string urgency "critical | urgent | standard"
        Point location "2dsphere Index [lng, lat]"
        date neededBy "Indexed"
        string status "created | matching | notifying | fulfilled | cancelled | expired"
        string idempotencyKey "Unique Compound with hospitalId"
        object workflow "batchNo, nextActionAt, lockedUntil, currentRadiusKm"
        Array revealedContacts "Populated only upon accept"
    }

    NOTIFICATION {
        ObjectId _id PK
        ObjectId requestId FK "Compound Unique with donorId"
        ObjectId donorId FK "Indexed with response"
        number batchNo
        string response "pending | accepted | declined | expired"
        date expiresAt "Indexed"
        date respondedAt
        Array channelStatuses "in_app, email, web_push"
    }

    INVENTORY_STOCK {
        ObjectId _id PK
        ObjectId facilityId FK "Compound Unique with bloodGroup and component"
        string bloodGroup
        string component
        number units "Non-negative"
        number lowStockThreshold
    }

    INVENTORY_LEDGER {
        ObjectId _id PK
        ObjectId facilityId FK "Indexed"
        string bloodGroup
        string component
        string movementType "receipt | disbursement | discard"
        number units
        number balanceAfter
        string referenceId
        date createdAt "Append-only"
    }

    AUDIT_LOG {
        ObjectId _id PK
        string actorId "Indexed"
        string action "Indexed (e.g. DONOR_CONTACT_REVEALED)"
        string targetId "Indexed (e.g. donorId)"
        object details "Metadata & requestId"
        date createdAt "Append-only"
    }

    MATCH_RUN {
        ObjectId _id PK
        ObjectId requestId FK "Indexed"
        ObjectId hospitalId FK
        string strategy "hybrid | geo_only | ml_only | baseline"
        string algorithmVersion
        string modelVersion
        Array candidates "Ranked candidates with distance & explanations"
    }
```
