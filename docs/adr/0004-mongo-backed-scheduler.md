# 4. MongoDB-Backed Lease-Locked Scheduler over Redis / BullMQ

Date: 2026-11-26  
Status: Accepted

## Context
The emergency notification workflow requires periodic evaluation:
1. Advancing the dispatch radius from 5 km to 10 km to 20 km when insufficient responses are received within the wait window.
2. Expiring unresponded notifications when their timeout passes.
3. Preventing multiple backend instances from concurrently dispatching duplicate batches for the same requisition.

Traditional background queues (e.g., BullMQ, Celery) require external Redis instances. Free cloud Redis providers (e.g., Upstash) have strict daily command limits (10,000 commands/day) which can be exhausted quickly during frequent polling.

## Decision
We implemented a **MongoDB-backed lease scheduler** directly inside the core backend:
- The `BloodRequest` collection includes an embedded `workflow` subdocument:
  - `workflow.batchNo`: current dispatch batch number.
  - `workflow.nextActionAt`: timestamp when the next radius expansion or batch check is due.
  - `workflow.lockedUntil`: distributed lease expiration timestamp.
  - `workflow.lockedBy`: worker process identifier.
- Workers poll for requests where `workflow.nextActionAt <= now` and (`workflow.lockedUntil === null || workflow.lockedUntil < now`) using atomic `findOneAndUpdate`.
- Leases are locked for 30 seconds and released immediately upon batch completion.

## Consequences
### Positive
- Zero external infrastructure dependencies: relies solely on the primary MongoDB Atlas replica set.
- Immune to external Redis command limits and third-party quota exhaustion.
- Idempotent and crash-resilient: if a container terminates mid-process, the lease automatically expires after 30 seconds, allowing another worker to resume the requisition.

### Negative / Trade-offs
- Polling generates periodic lightweight queries against indexed fields (`workflow.nextActionAt: 1, status: 1`). Mitigated by a compound sparse index and configurable polling intervals (10–30s).
