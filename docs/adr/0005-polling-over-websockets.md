# 5. TanStack Query HTTP Polling over Persistent WebSockets

Date: 2026-11-26  
Status: Accepted

## Context
Hospital clinicians and voluntary donors require near real-time status updates:
- Hospitals need live fulfillment counters and revealed donor contacts as acceptances arrive.
- Donors need an updated inbox when an emergency dispatch is broadcast nearby.

Full duplex WebSockets or Server-Sent Events (SSE) introduce operational complexities on free cloud infrastructure:
1. Render free-tier web services drop idle TCP connections and spin down after 15 minutes of inactivity.
2. Vercel serverless frontend deployments cannot host persistent WebSocket connections without dedicated external routing relays.
3. Firewalls and hospital proxy networks frequently terminate or block persistent WebSocket handshakes.

## Decision
We chose **HTTP Polling via TanStack Query** paired with **Web Push Notifications**:
- The React client polls active requests and notification inboxes with configurable jittered intervals (`refetchInterval: 5000` to `15000ms`), automatically disabling polling when the browser tab is hidden or blurred.
- Out-of-band alerts (when the browser or PWA is closed) are delivered via the **W3C Web Push API** using VAPID keys, waking up the donor's device natively.

## Consequences
### Positive
- Zero persistent socket state on the backend: compatible with serverless Edge CDNs (Vercel) and container restarts (Render).
- Naturally resilient to intermittent mobile network disconnects: each poll is an independent idempotent HTTP request.
- Respects mobile device battery life by pausing background polling when tabs are inactive.

### Negative / Trade-offs
- Slight latency in UI updates (average delay equal to half the poll interval, ~3–5 seconds), which is fully acceptable for clinical transfusion workflows where donor travel takes 15–45 minutes.
