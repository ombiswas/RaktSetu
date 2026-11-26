# 6. Seeded Synthetic Universe over Real Citizen Personal Data

Date: 2026-11-26  
Status: Accepted

## Context
Developing and validating an emergency blood-matching system requires evaluating matching performance, spatial radius expansions, and response probabilities across hundreds of requests and thousands of candidate donors.
Blood donor records contain highly sensitive **Protected Health Information (PHI)** and **Personally Identifiable Information (PII)**, including exact GPS home coordinates, phone numbers, weight, date of birth, and transfusion eligibility histories. Using scraped, unconsented, or pseudo-anonymized real records creates severe legal and ethical liabilities under data protection regulations (DISHA, GDPR, India Digital Personal Data Protection Act 2023).

## Decision
We chose to evaluate and test the platform using a **Seeded Deterministic Synthetic Universe**:
- All donor profiles, coordinates, blood types, and donation histories are synthesized using a cryptographically sound pseudo-random number generator (`SeededPRNG`) rooted in a documented seed (e.g., `seed = 42`).
- Ground-truth donor behavior simulates latent altruism, transit readiness, time-of-day availability, and distance-decay friction unobserved by the model.
- Demo donors seeded in staging environments are clearly identified with names like `Aarav Sharma (Demo)`, email addresses in `@demo.raktsetu.org`, and phone numbers with `+91-999-DEMO-XXXX`.

## Consequences
### Positive
- Zero risk of leaking real citizen healthcare data or violating patient confidentiality laws.
- Complete scientific reproducibility: running tests or sensitivity simulations on the same seed produces bit-for-bit identical results across machines and CI pipelines.
- Transparent academic integrity: all performance metrics are published with the explicit clarification that they represent "simulation results."

### Negative / Trade-offs
- Synthetic donor response behavior simplifies complex human sociological nuances (e.g., severe weather, localized festival traffic). Addressed by conducting sensitivity analyses across diverse parameter ranges.
