# RaktSetu (रक्तसेतु)

RaktSetu is an emergency blood-donor matching platform built with TypeScript (MERN stack) and a Python FastAPI ML ranking service.

## Architecture Overview

- **`client/`**: React TypeScript frontend for emergency requests and donor management.
- **`server/`**: Express + TypeScript backend applying strict layered architecture (`routes -> controller -> service -> repository -> model`) with pure domain logic and dependency injection (`server/src/container.ts`).
- **`ml-service/`**: Python FastAPI machine learning service for donor proximity and response ranking. ML ranks donors only after strict medical compatibility and eligibility constraints have passed.
- **`docs/`**: Engineering guidelines, conventions (`docs/CONVENTIONS.md`), and API contracts.

## Prerequisites

- Node.js >= 20.x
- Python >= 3.11
- Docker & Docker Compose

## Infrastructure

Run core local infrastructure using Docker:

```bash
docker compose up -d mongo
```

## Conventions

Refer to [docs/CONVENTIONS.md](file:///d:/Projects/RaktSetu/docs/CONVENTIONS.md) for architectural guidelines, naming standards, commit format, and branching strategies.
