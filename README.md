# RaktSetu (रक्तसेतु)

RaktSetu is an emergency blood-donor matching platform built with TypeScript (MERN stack) and a Python FastAPI ML ranking service.

## Architecture Overview

- **`client/`**: Standalone React + TypeScript (Vite) frontend for emergency requests and donor management. Contains its own isolated tooling, dependencies, and linting.
- **`server/`**: Standalone Express + TypeScript backend applying strict layered architecture (`routes -> controller -> service -> repository -> model`) with pure domain logic and dependency injection (`server/src/container.ts`). Contains its own isolated tooling, dependencies, and linting.
- **`ml-service/`**: Python FastAPI machine learning service for donor proximity and response ranking. ML ranks donors only after strict medical compatibility and eligibility constraints have passed.
- **`docs/`**: Engineering guidelines, conventions (`docs/CONVENTIONS.md`), and API contracts.

## Git Hooks Setup

The repository uses standalone, dependency-free POSIX git hooks located in `.githooks/`. No root Node packages or dependencies are required.

To activate the hooks in your local clone, run:

```bash
git config core.hooksPath .githooks
```

- **`commit-msg`**: Validates commit messages against the Conventional Commits standard (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `build`, `perf`, `style`), permitting standard merge and revert commits.
- **`pre-commit`**: Automatically runs lint and typecheck only on apps (`client/`, `server/`) with staged changes. Gracefully skips checks if an app's `node_modules/` is not yet installed.

## Prerequisites

- Node.js >= 20.x
- Python >= 3.11
- Docker & Docker Compose

## App Installation & Scripts

Each application operates independently with zero root tooling:

### Client
```bash
cd client
npm install
npm run lint
npm run build
```

### Server
```bash
cd server
npm install
npm run lint
npm run build
```

## Infrastructure

Run core local infrastructure using Docker:

```bash
docker compose up -d mongo
```

## Conventions

Refer to [docs/CONVENTIONS.md](file:///d:/Projects/RaktSetu/docs/CONVENTIONS.md) for architectural guidelines, naming standards, commit format, and branching strategies.
