# RaktSetu OpenAPI 3.1.0 Specification

This directory holds the OpenAPI 3.1 contract for RaktSetu.

## Accessing Documentation

- **Local Development**: When running `server` locally in development mode (`NODE_ENV=development` or `test`), the interactive Swagger UI documentation is available at:
  ```
  http://localhost:5000/docs
  ```
- **Raw OpenAPI JSON Schema**:
  ```
  http://localhost:5000/docs/openapi.json
  ```
- **Offline / Statically**:
  The complete specification is preserved at [`docs/api/openapi.json`](./openapi.json).

## Design Philosophy

1. **Strict Decoupling**: Client and Server never share code or type imports directly. The OpenAPI document serves as the single source of truth for all API contracts.
2. **Standard HTTP Semantics**:
   - `200 OK`: Successful synchronous query or operation.
   - `201 Created`: Resource successfully created (Blood Request, Donor profile).
   - `400 Bad Request`: Input validation failed (validated via Zod schemas).
   - `401 Unauthorized`: Missing, expired, or invalid JWT access token.
   - `403 Forbidden`: Insufficient role permissions or ownership check failed.
   - `404 Not Found`: Target entity does not exist.
   - `409 Conflict`: Concurrency conflict (e.g., race condition on accepting final required unit, email duplicate).
   - `410 Gone`: Expired notification or action window.
   - `429 Too Many Requests`: Rate limit exceeded.
