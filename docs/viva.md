# RaktSetu: Technical Defense & Viva Examination Guide

This document contains 25 likely technical, architectural, and algorithmic viva questions with direct, honest answers grounded in the real implementation and empirical benchmarks.

---

### Q1. What is RaktSetu, and what core problem does it solve?
**Answer**: RaktSetu is an emergency blood-donor matching and dispatch system. Conventional blood donation relies on broad-spectrum social media broadcasts, which suffer from severe donor notification fatigue, duplicate physical arrivals, and clinical incompatibility. RaktSetu solves this by combining **strict rule-based medical compatibility filtering** with **geospatial proximity ordering** and **calibrated machine learning** to dispatch small, targeted batches of nearby, eligible donors until requisitions are fulfilled.

---

### Q2. Why did you choose MongoDB with `2dsphere` indexing instead of PostgreSQL with PostGIS?
**Answer**:
1. **Document Locality**: RaktSetu requires storing nested histories (prior donation dates, multi-channel notification statuses, contact reveal audit logs) within single documents without multi-table join latency.
2. **Atomic Single-Document Mutations**: Critical concurrency locks (e.g., claiming the last available blood unit via `$inc` when `unitsConfirmed < unitsNeeded`) execute atomically in MongoDB without multi-statement transaction locks.
3. **100% Free Tier Hosting**: MongoDB Atlas offers a perpetual M0 free cluster (512 MB storage, automatic failover) that handles our 2dsphere radial queries within 20 ms. While PostGIS has superior spatial analysis functions, MongoDB 2dsphere is more than sufficient for radial city dispatches ($d \le 20\text{ km}$), while complex road network routes are delegated to OpenRouteService.

---

### Q3. Why is the ML service separated into a Python FastAPI microservice rather than running inside Node.js?
**Answer**:
1. **Ecosystem**: Python possesses the de-facto standard scientific tooling (Scikit-learn, Pandas, Numpy, Isotonic Calibration) needed for calibrated response modeling.
2. **Process Stability**: Running Python models in Node.js via child processes or WebAssembly causes severe heap fragmentation and memory leaks.
3. **Free Tier Allocation**: Hugging Face Spaces grants 2 vCPU and 16 GB RAM for free on Docker SDK, whereas Render free web services are constrained to 512 MB RAM.
4. **Resilience**: The Node backend depends strictly on an interface (`ResponsePredictorPort`). If the Python ML service fails or exceeds its 3-second timeout, Node automatically falls back to `geo_only` ranking without dropping the emergency request.

---

### Q4. How do you strictly prevent data leakage in the ML response prediction model?
**Answer**:
Every feature used in training and inference is strictly **pre-notification**:
- Features available *before* sending the message: physical distance, estimated travel time, days since last donation, trailing 12-month donation count, historical response rate, trailing 7-day notification count (fatigue), hour of day, day of week, urgency tier, and units needed.
- Post-notification outcomes (whether the donor saw the alert, whether they accepted, call duration) are strictly excluded from the feature matrix.
- This is exhaustively verified by automated CI unit tests (`test_leakage.py`) that enforce zero post-dispatch feature contamination.

---

### Q5. What are the exact pre-notification features used by the ML model?
**Answer**:
1. `distance_km`: Haversine or road distance to the transfusion center.
2. `travel_minutes`: Routing provider travel duration.
3. `days_since_last_donation`: Elapsed days since preceding phlebotomy.
4. `donations_last_12m`: Confirmed donations in trailing 365 days.
5. `past_response_rate`: Ratio of prior emergency accepts over past dispatches.
6. `past_notifications_7d`: Dispatch frequency in the trailing 7 days (donor fatigue tracker).
7. `hour_of_day`: Integer 0–23.
8. `day_of_week`: Integer 0–6 (Monday=0).
9. `urgency`: One-hot encoded tier (`critical`, `urgent`, `standard`).
10. `units_needed`: Requisition unit volume.
11. `blood_group_rarity`: Population frequency of donor blood type.

---

### Q6. What is the role of ML in RaktSetu, and what hard constraints override it?
**Answer**:
ML **never** decides who is medically permitted to donate. Medical eligibility and ABO/Rh compatibility are hard, immutable mathematical constraints evaluated as pure functions with zero I/O. The ML model is purely a ranking tie-breaker that orders candidates *who have already passed 100% of medical and distance checks*.

---

### Q7. How does the two-stage medical eligibility guard work?
**Answer**:
1. **Database Stage**: MongoDB compound query filters donors by ABO/Rh compatibility, `isAvailable: true`, and `nextEligibleAt <= now`.
2. **Pure Domain Second Guard**: An in-memory pure domain function (`evaluateEligibility`) re-evaluates candidate profiles against strict statutory policies:
   - Minimum age $\ge 18$, maximum age $\le 65$.
   - Minimum body weight $\ge 45\text{ kg}$ (standard) or $\ge 50\text{ kg}$ (RaktSetu safety policy).
   - Minimum donation intervals (90 days for males, 120 days for females).
   - Temporary medical deferral timestamps.
   - Quiet hours restrictions (e.g. 22:00–06:00 unless urgency is `critical`).
This guarantees that database index desynchronization can never lead to notifying an ineligible donor.

---

### Q8. What happens if the ML microservice times out or fails completely?
**Answer**:
The `HttpResponsePredictorAdapter` in Node.js enforces a strict 3-second HTTP timeout with a fallback try-catch block. When the ML service is unreachable, it logs a warning and returns `fallbackUsed: true`, prompting `MatchingEngineService` to dynamically switch to `geo_only` ranking (sorting by shortest road or Haversine distance). The emergency dispatch continues uninterrupted.

---

### Q9. How does the adaptive radius expansion algorithm work?
**Answer**:
The matching engine begins with an initial search radius of 5 km. If fewer than `minCandidates` (default: 5) are identified, or if all notified candidates decline/time out, the background scheduler expands the radius in discrete steps: $5\text{ km} \rightarrow 10\text{ km} \rightarrow 20\text{ km}$. This prevents notifying distant donors prematurely when local donors are available.

---

### Q10. How do you prevent race conditions when two donors accept the final required blood unit simultaneously?
**Answer**:
We use MongoDB atomic field updates with conditional criteria:
```ts
const updated = await BloodRequestModel.findOneAndUpdate(
  { _id: requestId, status: { $in: ['notifying', 'partially_fulfilled'] }, unitsConfirmed: { $lt: unitsNeeded } },
  { $inc: { unitsConfirmed: 1 }, $push: { revealedContacts: newContact } },
  { new: true }
);
```
If two donors click "Accept" simultaneously for 1 remaining unit, MongoDB's document-level lock executes sequentially:
- The first donor increments `unitsConfirmed` and receives HTTP 200 OK.
- The second donor's query fails the condition `unitsConfirmed < unitsNeeded`, returning `null`. The backend immediately rolls back their response to `declined` or `expired` and returns **HTTP 409 Conflict** with an informative message ("This requisition was just fulfilled by another donor. Thank you!").

---

### Q11. How is donor privacy protected, and when are contact details revealed?
**Answer**:
A donor's real full name, phone number, and exact home GPS coordinates are **never returned** by any public or matching endpoint. Candidates are represented solely by obfuscated IDs, blood type, and rough distance. Donor contact details are appended to the requisition *only after the donor explicitly accepts an emergency dispatch*. Furthermore, every hospital view of donor contacts is audited in an append-only `AuditLog` collection recording `actorId`, `targetId`, `timestamp`, and `requestId`.

---

### Q12. How do you ensure location privacy in the matching engine?
**Answer**:
During matching runs, coarse location coordinates (rounded to ~1.1 km precision) are used for ranking visualizations and match logs. Exact donor home coordinates are stored only on the donor profile collection accessible exclusively by the donor themselves (`/api/donors/me`) and the internal spatial query engine.

---

### Q13. Why did you choose a MongoDB-backed lease scheduler instead of Redis / BullMQ or Celery?
**Answer**:
1. **Free Tier Limits**: Free cloud Redis services limit requests to 10,000 commands/day, which polling jobs easily exhaust.
2. **Zero Extra Dependencies**: MongoDB Atlas is already part of the stack. We store `workflow.lockedUntil` and `workflow.lockedBy` in the `BloodRequest` document.
3. **Lease Safety**: Workers acquire an atomic 30-second lease via `findOneAndUpdate`. If a container crashes, the lease automatically expires, allowing another worker to resume the workflow without stuck queues.

---

### Q14. Why did you choose TanStack Query HTTP polling instead of persistent WebSockets?
**Answer**:
1. **Free Tier Architecture**: Render's free tier spins down idle instances and terminates long-lived WebSocket connections after 15 minutes. Vercel serverless Edge functions do not support long-lived socket servers.
2. **Mobile Resilience**: Intermittent mobile 4G/5G connections drop WebSockets repeatedly, requiring reconnect/sync logic. TanStack Query HTTP polling with exponential backoff handles reconnections natively and pauses when the browser tab is hidden.
3. **Out-of-Band Delivery**: When the user's browser is closed, WebSockets are useless anyway; the W3C Web Push API delivers native push notifications to the donor's OS.

---

### Q15. How do you prevent NoSQL injection in MongoDB queries?
**Answer**:
1. **Express Sanitization**: A custom `mongoSanitizeMiddleware` recursively strips keys starting with `$` or containing `.` from `req.body`, `req.query`, and `req.params`.
2. **Zod Validation**: Every endpoint passes inputs through strict Zod schemas that validate exact types, string lengths, and enums before reaching controllers.
3. **Mongoose Parameter Binding**: Query filters use explicitly named fields (e.g. `{ bloodGroup: dto.bloodGroup }`) rather than passing raw objects to Mongoose.

---

### Q16. How does your authentication and token rotation architecture work?
**Answer**:
1. **Dual Token System**: Short-lived JWT access tokens (15-minute lifetime) carry the user's `id` and `role`. Long-lived refresh tokens (7-day lifetime) are stored in secure, `httpOnly`, `sameSite: strict` cookies.
2. **Token Rotation & Family Revocation**: Every call to `/api/auth/refresh` revokes the old refresh token and issues a new one within a cryptographic `family`. If a revoked token is replayed (indicating token theft), the entire family is immediately invalidated, forcing the legitimate user to re-authenticate.
3. **Hashing**: Passwords are saved as Argon2id hashes (`@node-rs/argon2`) with memory and CPU cost parameters resisting GPU brute-force attacks.

---

### Q17. What is the purpose of the idempotency key in emergency request creation?
**Answer**:
Emergency dispatches trigger external push notifications and emails. If a hospital user experiences a network glitch and clicks "Submit" twice, duplicate dispatches must not occur. The client sends a unique `Idempotency-Key` header (UUID v4). MongoDB enforces a compound unique index on `{ hospitalId: 1, idempotencyKey: 1 }`, guaranteeing that network retries return the original created request instead of spawning a second dispatch workflow.

---

### Q18. What did your empirical simulation experiments show when comparing ML-only versus Hybrid ranking?
**Answer**:
In our controlled Monte Carlo simulation across 30 emergency requisitions (seed 42):
- **`ml_only` suffered disastrous performance**: Average donor travel distance jumped by **+71.98%** (from 4.66 km to 8.02 km), which caused time-to-fulfillment to worsen by **+43.63%** ($p = 0.0001$). This proved that ranking solely on willingness without distance constraints notifies eager donors who are too far away to arrive in time.
- **`hybrid` achieved the best overall outcome**: It achieved the highest acceptance rate (**70.78%** vs. 69.89% baseline) and the fastest fulfillment time (**6.23 minutes** vs. 6.54 minutes baseline), while keeping donor travel distance to a practical 4.99 km (+0.33 km over baseline).

---

### Q19. What throughput and latency did the system achieve under load testing at 5,000 donors?
**Answer**:
In our benchmark using `autocannon` with 30 concurrent connections querying MongoDB with 5,000 spatial donor records:
- **Throughput**: 481 requests / second.
- **Average Latency**: 20.25 ms.
- **p99 Latency**: 53.00 ms.
- **Error Rate**: 0.00% (zero HTTP 5xx errors across 1,443 requests).

---

### Q20. Why do you use synthetic data for testing and simulation instead of real patient/donor records?
**Answer**:
Blood donor records contain sensitive Protected Health Information (PHI) and PII. Scraping or using real citizen medical records without informed consent violates data protection legislation (DISHA, GDPR, India DPDP Act 2023). Our synthetic universe generator uses a deterministic PRNG (`seed = 42`) to create statistically realistic donor distributions around Dehradun, providing complete academic reproducibility without ethical or legal compromises.

---

### Q21. What happens when a hospital cancels a request mid-dispatch?
**Answer**:
The request transitions from `notifying` or `partially_fulfilled` to `cancelled`. The transition function validates the state machine, marks all outstanding `pending` notifications as `expired`, and stops the background scheduler from expanding the search radius or dispatching further batches.

---

### Q22. How are blood stock levels tracked, and how do you guarantee non-negative inventory?
**Answer**:
RaktSetu implements an **immutable double-entry ledger** pattern:
1. Every receipt, disbursement, or discard is recorded as an append-only `InventoryLedger` document with `balanceAfter`.
2. The current balance is held in `InventoryStock` with a unique index on `{ facilityId: 1, bloodGroup: 1, component: 1 }`.
3. Disbursements execute atomic decrements conditioned on `units: { $gte: requestedUnits }`. If stock is insufficient, the operation fails and throws an `InsufficientStockError` before any write occurs.

---

### Q23. What are the NFR (non-functional requirements) targets and how were they verified?
**Answer**:
1. **Response Time**: Emergency requisition creation and initial batch matching executes in $< 200\text{ ms}$ (verified at $\approx 20\text{ ms}$).
2. **Reliability & Idempotency**: Zero duplicate dispatches on duplicate HTTP requests (verified via integration tests).
3. **Availability**: Non-blocking graceful fallbacks for ML inference and routing providers (verified via adapter unit tests).
4. **Code Quality**: 100% strict TypeScript (no `any`), zero ESLint warnings, and 121 passing Vitest tests spanning unit, integration, and end-to-end flows.

---

### Q24. What does RaktSetu explicitly NOT claim? (Honest Scope Boundary)
**Answer**:
1. RaktSetu **does not claim** to predict whether a donor will arrive at the hospital, only their likelihood of *responding positively to an alert*.
2. RaktSetu **does not replace** hospital laboratory serology or cross-matching (e.g., Coombs test, infectious disease screening).
3. RaktSetu **does not guarantee** emergency transit traffic speeds; driving estimates rely on public OpenRouteService heuristics.
4. RaktSetu's empirical results represent **simulation results** on synthetic Dehradun data, not a randomized clinical trial on real patients.

---

### Q25. If you had 6 more months to work on RaktSetu, what would you improve next?
**Answer**:
1. **Live GPS Telemetry with Privacy Geofencing**: Enable opt-in real-time donor transit tracking using temporary tokenized WebSockets once a donor accepts, discarding GPS traces immediately after hospital check-in.
2. **e-RaktKosh Integration**: Build an automated FHIR/HL7 adapter to synchronize inventory directly with India's national e-RaktKosh blood bank registry.
3. **Offline-First PWA with Background Sync**: Implement full ServiceWorker IndexedDB caching so donors in low-connectivity Himalayan foothills can read dispatches and queue acceptance offline.
4. **Contextual Reinforcement Learning (Bandits)**: Replace static batch sizes with contextual multi-armed bandits that dynamically tune notification batch sizes $K$ based on real-time urgency and local donor response velocity.
