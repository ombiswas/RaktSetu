# RaktSetu (रक्तसेतु)

> **Emergency Voluntary Blood-Donor Matching & Dispatch System**  
> Built with TypeScript (MERN Stack: React 18, Express, Node.js 22, MongoDB 7.0) and a Python 3.11 FastAPI Machine Learning Microservice.

[![CI & Deployment Pipeline](https://github.com/raktsetu/raktsetu/actions/workflows/ci.yml/badge.svg)](https://github.com/raktsetu/raktsetu/actions/workflows/ci.yml)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1.0-green.svg)](docs/api/openapi.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Real Secrets](https://img.shields.io/badge/Security-Zero%20Committed%20Secrets-brightgreen.svg)](#security--zero-secrets)

---

## 1. What It Is

RaktSetu is a high-reliability emergency voluntary blood-donor matching platform designed for clinical transfusion centers and state emergency networks. When rare or urgent blood components are needed, traditional social media broadcasts cause notification fatigue, uncoordinated physical arrivals, and clinical incompatibility.

RaktSetu replaces broadcast chaos with an orchestrated, multi-tier dispatch workflow:
1. **Two-Stage Medical Guard**: Hard mathematical evaluation of ABO/Rh compatibility and donor deferral eligibility (age, weight, donation interval, quiet hours) before any donor is considered.
2. **Adaptive Radial Expansion**: Dynamic candidate discovery expanding outward ($5\text{ km} \rightarrow 10\text{ km} \rightarrow 20\text{ km}$) only when closer donors are insufficient or unresponsive.
3. **Calibrated ML Response Ranking**: Microservice predicts real-time response likelihood using strictly pre-notification features, balancing responsiveness with transit distance ($0.6 \cdot p + 0.4 \cdot [1 - \text{dist}/\text{maxDist}]$).
4. **Atomic Concurrency Allocation**: Document-level optimistic reservation ensures that simultaneous donor accepts never over-fulfill a requisition.
5. **Audited Privacy Reveal**: Exact donor identity, phone number, and GPS coordinates remain cryptographically concealed until a donor confirms acceptance; every hospital view is recorded in an append-only audit trail.
6. **Non-Negative Double-Entry Inventory**: Hospital blood bank stock is audited through append-only ledger entries preventing inventory corruption.

---

## 2. Architecture Sketch

```
[ Hospital User / Clinician ]          [ Voluntary Donor (Citizen) ]
             |                                       |
             +-------------------+-------------------+
                                 | (HTTPS)
                                 v
                 +-------------------------------+
                 |    React 18 SPA (Vercel)      |
                 |  TanStack Query, Tailwind CSS |
                 +---------------+---------------+
                                 | (REST / API / Cookies)
                                 v
                 +-------------------------------+
                 |  RaktSetu Express API (Render)|
                 |     Node.js 22 Monolith       |
                 |  - Routes -> Controllers      |
                 |  - Application Services       |
                 |  - Pure Domain Logic Layer    |
                 |  - Lease-Locked Scheduler     |
                 +-------+---------------+-------+
                         |               |
       (Pre-Notification |               | (Mongoose ODM / 2dsphere)
        Features / POST) v               v
+------------------------+----+    +-----+-----------------------+
|  ML Service (FastAPI)       |    | MongoDB Atlas Replica Set   |
|  - Calibrated XGBoost / LR  |    | - 2dsphere Geospatial Index |
|  - Isotonic Regression      |    | - Compound TTL Indexes      |
|  (Hugging Face Docker Space)|    | - Atomic $inc & $push       |
+-----------------------------+    +-----------------------------+
```

---

## 3. UI Progression & Key Flows (Screenshots)

```carousel
### Hospital Emergency Requisition Dashboard
Clinical staff enter needed units, component (`whole_blood`, `prbc`), blood group, and urgency.
Initial matching radius defaults to 5 km with estimated transit buffers.
<!-- slide -->
### Live Matching & Radial Radar Monitor
Displays live candidate dispatch batches, active wait windows, and real-time response counters.
Background polling with TanStack Query automatically reflects donor responses.
<!-- slide -->
### Donor Emergency Dispatch Drawer & Inbox
Donors receive unobtrusive alerts. Distance and hospital name are visible; exact coordinates remain private.
One-click "Accept" or "Decline" with optimistic concurrency conflict prevention.
<!-- slide -->
### Audited Contact Reveal Modal
Once a donor accepts, their contact number and name are unlocked exclusively for the requesting hospital.
Every contact reveal generates an immutable `AuditLog` entry.
<!-- slide -->
### Hospital Blood Stock & Double-Entry Ledger
Complete visibility into available blood components with receipt, disbursement, and discard tracking.
Enforces non-negative inventory balances with atomic validation.
```

---

## 4. Quick Start with Docker Compose

Spin up the complete local environment (MongoDB 7.0, Python ML Service, and Node.js Server) with a single command:

```bash
# Clone the repository
git clone https://github.com/raktsetu/raktsetu.git
cd raktsetu

# Launch all infrastructure and backend services
docker compose up -d

# Seed sample Dehradun hospitals and 250 demo donors
./scripts/seed
```

**Services will be accessible at:**
- **Express API Backend**: `http://localhost:5000`
- **Interactive OpenAPI Documentation**: `http://localhost:5000/docs`
- **Python ML Inference Microservice**: `http://localhost:7860/health`
- **MongoDB**: `localhost:27017`

---

## 5. Running Locally (Without Docker)

### Prerequisites
- **Node.js**: `>= 20.x` (v22 recommended)
- **Python**: `>= 3.11` (with `uv` recommended)
- **MongoDB**: Running locally at `mongodb://localhost:27017/raktsetu` or on MongoDB Atlas

### 1. ML Microservice Setup
```bash
cd ml-service
uv venv --python 3.11 .venv
# On Windows: .venv\Scripts\activate | On Linux/macOS: source .venv/bin/activate
uv pip install -r requirements.txt
uv run uvicorn app.main:app --host 0.0.0.0 --port 7860
```

### 2. Express Backend Setup
```bash
cd server
npm install
npm run dev
```

### 3. React Frontend Setup
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## 6. Environment Variables Reference

Copy `.env.example` templates in each respective application folder:

### Server (`server/.env`)
| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Runtime environment (`development`, `test`, `production`) |
| `PORT` | `5000` | HTTP port |
| `MONGO_URI` | `mongodb://localhost:27017/raktsetu` | MongoDB connection URI |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `JWT_SECRET` | *(Dev default)* | Signing key for JWT access tokens |
| `ML_SERVICE_URL` | `http://localhost:7860` | Internal URL to Python FastAPI service |
| `ML_SERVICE_API_KEY`| *(Dev default)* | Shared internal API key (`X-Internal-Key`) |
| `SENTRY_DSN` | *(Optional)* | Sentry DSN for server error tracking |

### Client (`client/.env`)
| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `/api` | Base API endpoint (proxied via `vercel.json` in production) |
| `VITE_SENTRY_DSN` | *(Optional)* | Sentry DSN for browser telemetry |

### ML Microservice (`ml-service/.env`)
| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `INTERNAL_API_KEY` | `raktsetu-dev-internal-key-secure` | Internal key checked against `X-Internal-Key` header |
| `PORT` | `7860` | Listening port for FastAPI / Uvicorn |

---

## 7. Available Scripts

Each sub-application maintains independent, decoupled tooling:

| Command | Working Directory | Action |
| :--- | :--- | :--- |
| `./scripts/seed` | Repository Root | Seeds 1 admin, 4 verified Dehradun hospitals, and 250 demo donors (idempotent) |
| `npm run test` | `server/` | Runs all 121 unit, integration, and E2E tests via Vitest |
| `npm run lint` | `server/` / `client/` | Executes ESLint with strict TypeScript rules |
| `npm run typecheck`| `server/` / `client/` | Validates TypeScript types (`tsc --noEmit`) |
| `npm run build` | `server/` / `client/` | Produces production bundles |
| `uv run pytest` | `ml-service/` | Runs 27 ML validation, data leakage, and API tests |
| `uv run ruff check .`| `ml-service/` | Lints Python code via Ruff |

---

## 8. Verified Performance Benchmarks

All figures are taken directly from real execution outputs on the testing suite:

- **Unit & Integration Test Suite**: **121 passed (121)** across 27 test files in 11.08s.
- **ML Service Test Suite**: **27 passed (27)** with zero data leakage in 8.77s.
- **5,000-Donor High-Concurrency Scale Test (Autocannon)**:
  - **Throughput**: 481 requests / second.
  - **Average Latency**: 20.25 ms.
  - **p99 Latency**: 53.00 ms.
  - **Error Rate**: 0.00% (1,443 successful requests).
- **Simulation Results (30 Emergency Requisitions, Seed 42)**:
  - **Hybrid Strategy**: Response rate **70.78%** (95% CI: [63.33%, 78.89%]), Time to fulfillment **6.23 minutes** (95% CI: [5.46, 7.08 min]).
  - **ML-Only Failure**: Neglecting spatial distance caused donor travel distance to balloon by **+71.98%** (8.02 km vs. 4.66 km), increasing fulfillment delay by **+43.63%** ($p = 0.0001$).

---

## 9. Production Deployment Links (100% Free Tier)

| Service | Provider & Tier | Public Target | Runbook |
| :--- | :--- | :--- | :--- |
| **Frontend SPA** | Vercel (Hobby Free) | `https://raktsetu.vercel.app` | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#phase-4-vercel-deployment-react-frontend-spa) |
| **Express Backend** | Render (Free Docker Web Service)| `https://raktsetu-server.onrender.com` | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#phase-3-render-web-service-setup-express-backend) |
| **ML Microservice** | Hugging Face Spaces (Docker Free)| `https://<HF_USER>-raktsetu-ml-service.hf.space` | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#phase-2-hugging-face-spaces-setup-ml-microservice) |
| **OpenAPI Docs** | Express Native (Local / Non-Prod)| `http://localhost:5000/docs` | [docs/api/README.md](docs/api/README.md) |

---

## 10. System Limitations & Non-Claims

1. **Simulation Results Notice**: All comparative strategy numbers and response rates reported represent **simulation results** on a synthetic Dehradun universe.
2. **Clinical Boundary**: RaktSetu predicts response likelihood; it does not replace standard hospital pre-transfusion cross-matching, serological testing, or laboratory infection assays.
3. **Traffic Dynamics**: Driving duration estimates rely on public OpenRouteService heuristics and do not account for instantaneous real-time mountain landslides or roadblock diversions.
4. **Offline Operation**: In its current form, donors require an active cellular data or WiFi connection to respond to emergency dispatches.

---

## 11. Project Documentation Index

- [docs/architecture.md](docs/architecture.md): Complete architecture guide with 5 Mermaid diagrams (System Context, Layering, State Machine, Sequence, ER Diagram).
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Step-by-step production runbook, secret rotation, and rollback procedures.
- [docs/experiments.md](docs/experiments.md): Comprehensive evaluation methodology, simulation results tables, and sensitivity charts.
- [docs/viva.md](docs/viva.md): 25 likely technical and architectural viva questions with direct, honest answers.
- [docs/adr/](docs/adr/): Architectural Decision Records (ADR 0001 through 0006).
- [docs/api/](docs/api/): OpenAPI 3.1.0 JSON contract and documentation.
