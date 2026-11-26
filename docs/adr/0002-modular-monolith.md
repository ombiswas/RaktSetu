# 2. Modular Monolith Architecture over Microservices

Date: 2026-11-26  
Status: Accepted

## Context
Emergency blood dispatch requires low latency, strict transactional consistency when locking scarce units, and atomic audit logging. Microservice architectures introduce network latency, distributed transaction overhead (Saga/2PC), complex service meshes, and higher memory footprints that exceed free-tier container limits (Render 512 MB RAM).

## Decision
We chose a **Modular Monolith** architecture for the Node.js/Express backend:
- The codebase is structured into discrete domain modules under `server/src/modules/` (`auth`, `users`, `hospitals`, `donors`, `blood-requests`, `notifications`, `inventory`, `analytics`, `forecasting`, `experiments`).
- Layering is strictly enforced: `routes -> controller -> service -> repository -> model`.
- Cross-module communication occurs via defined service interfaces and dependency injection from `server/src/container.ts`. Singletons that hide state are prohibited.
- Domain rules (compatibility, eligibility, state machine, scoring) are isolated as pure functions without I/O.

## Consequences
### Positive
- Zero network latency between domain modules during urgent matching runs.
- Runs comfortably within a single Node.js 22 container utilizing ~90–140 MB of RAM, well within Render's 512 MB free tier.
- Highly testable: unit and integration tests run entirely in-process using Vitest and MongoMemoryServer in under 15 seconds.
- Clear module boundaries allow decomposing any module into an independent microservice in the future if required.

### Negative / Trade-offs
- Monolithic deployment: changes to one module require redeploying the backend service. Mitigated by automated GitHub Actions CI checking all modules on every PR.
