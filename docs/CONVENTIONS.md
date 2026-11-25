# RaktSetu Engineering Conventions

## 1. Backend Layered Architecture

All backend code in `server/` must adhere to a strict unidirectional layer hierarchy:

```
routes -> controller -> service -> repository -> model
```

- **Routes (`src/routes/`)**: Mount endpoints, attach middleware (auth, rate limiting), and wire requests to controller handlers.
- **Controllers (`src/controllers/`)**: Parse HTTP requests, validate input via Zod schemas, pass typed input to services, and send HTTP responses. No business logic.
- **Services (`src/services/`)**: Implement business logic, orchestration, and workflow decisions. Consume domain rules and communicate with data repositories or external ports.
- **Domain Rules (`src/domain/`)**: Pure functions containing medical eligibility, ABO/Rh compatibility, and business rules. Zero I/O, zero network, zero database access. Exhaustively unit tested.
- **Repositories (`src/repositories/`)**: The ONLY layer permitted to interact with Mongoose models and the database. Expose domain-level data operations.
- **Models (`src/models/`)**: Mongoose schemas and database document type definitions.

### Dependency Injection & Ports
- Rely on interfaces (ports) for external services (ML ranking, SMS/push, email, routing).
- Register and resolve all dependencies in `server/src/container.ts`.
- Avoid global mutable singletons.

## 2. ML & Medical Hard Constraints
- Medical compatibility (blood group matching, deferral periods, donation eligibility) is a hard filter enforced in pure domain logic.
- The Python FastAPI ML service ranks donors solely from the candidate pool that has already met all medical and eligibility constraints.

## 3. Naming Conventions

- **Files & Directories**: `kebab-case` (e.g., `donor-eligibility.service.ts`, `auth.controller.ts`).
- **Interfaces & Types**: `PascalCase` (e.g., `DonorRepositoryPort`, `CompatibilityResult`).
- **Classes**: `PascalCase` (e.g., `DonorService`, `MongoDonorRepository`).
- **Functions & Methods**: `camelCase` (e.g., `isEligibleToDonate`, `findNearestEligibleDonors`).
- **Constants**: `UPPER_SNAKE_CASE` (e.g., `DEFAULT_SEARCH_RADIUS_KM`, `MINIMUM_DONATION_INTERVAL_DAYS`).

## 4. Git & Commit Style

We use the [Conventional Commits](https://www.conventionalcommits.org/) specification:

```
<type>(<scope>): <short description>
```

### Types
- `feat`: New feature or user-facing functionality
- `fix`: Bug fix
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `test`: Adding or correcting tests
- `docs`: Documentation updates
- `chore`: Tooling, build config, dependency updates, and maintenance
- `perf`: Code changes that improve performance

### Rules
- Keep commit descriptions in present imperative tense ("add feature" not "added feature").
- Small, atomic commits per logical change.
- Never commit `design.md` or `DESIGN.md`.

## 5. Branching Strategy

- `main`: Production-ready code. Protected branch.
- `feat/<topic>`: Feature branches.
- `fix/<issue-or-topic>`: Bug fix branches.
- `chore/<topic>`: Tooling, dependency, and maintenance updates.
- `docs/<topic>`: Documentation updates.
