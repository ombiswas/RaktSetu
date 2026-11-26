# Synthetic Donor-Request Dataset Assumptions

> [!IMPORTANT]
> **SYNTHETIC DATA DISCLAIMER**: All records, attributes, latent traits, and response labels generated in this dataset are 100% synthetically simulated for training, algorithmic validation, and stress-testing RaktSetu's emergency response prediction pipeline. No patient or real-world donor data is used or contained herein.

---

## 1. Latent Donor Traits (Unobserved by ML Models)

Real-world voluntary blood donors possess behavioral dynamics and unmeasured psychological or physical state variables that are not exposed to the notification matching engine. In this synthetic generation model, each donor is assigned four permanent latent traits:

1. **`latent_base_responsiveness` ($\theta_{\text{base}} \sim \mathcal{N}(0, 0.45)$)**:
   Intrinsic willingness to respond to emergency notifications regardless of distance or urgency.
2. **`latent_fatigue_sensitivity` ($\gamma_{\text{fatigue}} \sim \mathcal{U}(0.5, 1.5)$)**:
   Individual susceptibility to notification burnout when pings accumulate within a 7-day window.
3. **`latent_night_availability` ($\alpha_{\text{night}} \sim \mathcal{U}(0.15, 0.85)$)**:
   Likelihood of receiving and attending to notifications during off-hours (22:00 to 06:00).
4. **`latent_urgency_boost` ($\delta_{\text{urgency}} \sim \mathcal{U}(0.4, 1.4)$)**:
   Altruistic response multiplier when confronted with `critical` life-threatening shortages.

---

## 2. Pre-Notification Observed Features

To strictly prevent data leakage, the dataset records **only** features known prior to notification dispatch:

| Feature Name | Type | Description & Domain Bounds |
| :--- | :--- | :--- |
| `distance_km` | `float` | Road or Haversine distance from donor location to delivery site ($[0.2, 40.0]$ km). |
| `travel_minutes` | `float?` | Estimated travel duration. Simulated with $\approx 8\%$ missingness (`None`/`NaN`) to reflect routing service timeouts/fallback. |
| `days_since_last_donation` | `float` | Elapsed days since prior donation. Minimum 56 days (eligibility constraint satisfied). |
| `donations_last_12m` | `int` | Count of confirmed donations in the trailing 12 months ($[0, 4]$). |
| `past_response_rate` | `float` | Ratio of accepted or confirmed responses to past notification dispatches ($[0.0, 1.0]$). |
| `past_notifications_7d` | `int` | Cumulative notification dispatches received in preceding 7 calendar days ($[0, 7]$). |
| `hour_of_day` | `int` | Hour of dispatch in local timezone ($0 \dots 23$). |
| `day_of_week` | `int` | Day of week ($0 = \text{Monday}, \dots, 6 = \text{Sunday}$). |
| `urgency` | `str` | Urgency tier: `critical`, `urgent`, or `standard`. |
| `units_needed` | `int` | Units requested by transfusion center ($[1, 6]$). |
| `blood_group_rarity` | `float` | Population rarity frequency fraction (e.g., $O+ \approx 0.35$, $AB- \approx 0.01$). |

---

## 3. Generative Process & Ground-Truth Response Label

The binary response outcome $Y \in \{0, 1\}$ is generated via a latent logistic threshold mechanism:

$$\text{logit}(p_i) = \beta_0 + \sum_{k} \beta_k X_{i,k} + \text{Unobserved}(i) + \epsilon_i$$

### Explicit Parameterization:
- Baseline intercept $\beta_0 = -0.30$
- Distance friction $\beta_{\text{dist}} = -0.055 \times \text{distance\_km}$
- Travel time friction $\beta_{\text{travel}} = -0.025 \times \text{effective\_travel\_minutes}$
- Urgency shift:
  - `critical`: $+0.75 \times \delta_{\text{urgency}, i}$
  - `urgent`: $+0.35$
  - `standard`: $-0.10$
- Blood group rarity responsiveness: $+0.40 \times (1.0 - \text{blood\_group\_rarity})$
- Historical consistency: $+1.10 \times \text{past\_response\_rate}$
- Trailing frequency / fatigue penalty: $-0.32 \times \text{past\_notifications\_7d} \times \gamma_{\text{fatigue}, i}$
- Off-hours dampening: $-1.10 \times (1.0 - \alpha_{\text{night}, i})$ if $\text{hour} \in [22, 6]$
- Unobserved individual donor trait: $+\theta_{\text{base}, i}$
- Stochastic unobserved state / noise: $\epsilon_i \sim \text{Logistic}(0, 0.35)$

$$\mathbb{P}(\text{responded} = 1) = \frac{1}{1 + e^{-\text{logit}(p_i)}}$$

### Why the ML Model Cannot Perfectly Recover the True Generating Function:
1. **Unobserved Latent State**: Individual variance $\theta_{\text{base}, i}$, night sensitivity $\alpha_{\text{night}, i}$, and fatigue sensitivity $\gamma_{\text{fatigue}, i}$ are intrinsic to the donor and omitted from observed tabular features.
2. **Missing Routing Data**: $\approx 8\%$ of travel durations are unobserved / missing at random.
3. **Stochastic Additive Noise**: Independent non-deterministic perturbation $\epsilon_i$ simulates real-world contingencies (e.g., phone in silent mode, urgent family commitment, temporary battery drain).

---

## 4. Forbidden Leakage Attributes

Under no circumstance may post-notification interaction markers be collected, transformed, or evaluated by the response model. Forbidden features include:
- `responded`, `response_time_seconds`, `response_timestamp`
- `accepted`, `declined`, `arrived_at_center`, `donation_completed`
- `units_donated`, `donor_rating`, `cancellation_reason`
