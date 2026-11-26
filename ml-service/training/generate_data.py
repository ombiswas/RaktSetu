"""Synthetic donor-request interaction dataset generator.

SYNTHETIC DATA DISCLAIMER:
All generated records, latent traits, and response labels are entirely synthetic simulations
designed for training and verifying the RaktSetu ML response prediction service.
No real patient or donor data is generated or used.
"""

from __future__ import annotations

import argparse
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

# Constants for synthetic generation
BLOOD_GROUP_RARITIES = {
    "O+": 0.37,
    "A+": 0.30,
    "B+": 0.22,
    "AB+": 0.05,
    "O-": 0.03,
    "A-": 0.015,
    "B-": 0.01,
    "AB-": 0.005,
}

URGENCY_LEVELS = ["critical", "urgent", "standard"]
URGENCY_WEIGHTS = [0.15, 0.35, 0.50]


def generate_synthetic_data(
    n_donors: int = 1500,
    n_interactions: int = 25000,
    seed: int = 42,
    start_date: datetime | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Generate synthetic donor-request interactions with pre-notification features only.

    Donors are assigned unobserved latent traits (base responsiveness, availability pattern,
    and fatigue sensitivity). The binary `responded` label is determined via a logistic process
    governed by observed pre-notification features, unobserved donor traits, and stochastic noise.
    """
    rng = np.random.default_rng(seed)

    if start_date is None:
        start_date = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)

    # 1. Synthesize latent donor profiles (unobserved by the final model)
    donor_blood_groups = rng.choice(
        list(BLOOD_GROUP_RARITIES.keys()),
        size=n_donors,
        p=[v / sum(BLOOD_GROUP_RARITIES.values()) for v in BLOOD_GROUP_RARITIES.values()],
    )

    donors = []
    for i in range(n_donors):
        donor_id = f"SYNTH-DONOR-{i:05d}"
        bg = donor_blood_groups[i]
        donors.append(
            {
                "donor_id": donor_id,
                "blood_group": bg,
                "blood_group_rarity": BLOOD_GROUP_RARITIES[bg],
                # Unobserved latent traits
                "latent_base_responsiveness": rng.normal(0.0, 0.45),
                "latent_fatigue_sensitivity": rng.uniform(0.5, 1.5),
                "latent_night_availability": rng.uniform(0.15, 0.85),
                "latent_urgency_boost": rng.uniform(0.4, 1.4),
                # Historical priors for donors
                "prior_donations_12m": rng.integers(0, 5),
                "prior_days_since_donation": float(rng.integers(56, 450)),
                "prior_response_rate": float(np.clip(rng.beta(4.0, 2.0), 0.0, 1.0)),
            }
        )
    donor_df = pd.DataFrame(donors)

    # 2. Synthesize interaction events over a 90-day timeline
    interactions = []
    total_seconds = 90 * 24 * 3600

    for j in range(n_interactions):
        interaction_offset = rng.uniform(0, total_seconds)
        timestamp = start_date + timedelta(seconds=interaction_offset)
        hour = timestamp.hour
        day_of_week = timestamp.weekday()

        # Select a candidate donor
        donor_idx = rng.integers(0, n_donors)
        d = donor_df.iloc[donor_idx]

        # Pre-notification features
        # Distance: log-normal distribution centered around 6-8 km
        distance_km = float(np.clip(rng.lognormal(mean=2.0, sigma=0.6), 0.5, 45.0))

        # Travel minutes: ~2.2 mins per km + local traffic variance
        # ~8% chance of routing timeout / nullable value
        if rng.random() < 0.08:
            travel_minutes = np.nan
            effective_travel_minutes = distance_km * 2.5
        else:
            travel_minutes = float(np.clip(distance_km * 2.2 + rng.normal(3.0, 4.0), 2.0, 180.0))
            effective_travel_minutes = travel_minutes

        days_since_last_donation = float(
            np.clip(
                d["prior_days_since_donation"] + (interaction_offset / 86400),
                56.0,
                800.0,
            )
        )
        donations_last_12m = int(d["prior_donations_12m"])
        past_response_rate = float(d["prior_response_rate"])

        # Fatigue: past notifications in trailing 7 days
        past_notifications_7d = int(
            rng.choice([0, 1, 2, 3, 4, 5], p=[0.35, 0.30, 0.18, 0.10, 0.05, 0.02])
        )

        urgency = rng.choice(URGENCY_LEVELS, p=URGENCY_WEIGHTS)
        units_needed = int(rng.choice([1, 2, 3, 4], p=[0.45, 0.35, 0.15, 0.05]))
        blood_group_rarity = float(d["blood_group_rarity"])

        # 3. Ground truth label generation from documented logistic process
        # Baseline logit
        logit = -0.30

        # Physical distance friction
        logit += -0.055 * distance_km
        logit += -0.025 * effective_travel_minutes

        # Urgency dynamics (with donor's latent altruism)
        if urgency == "critical":
            logit += 0.75 * float(d["latent_urgency_boost"])
        elif urgency == "urgent":
            logit += 0.35
        else:
            logit += -0.10

        # Rarity awareness (donors with rare blood types feel higher responsibility)
        logit += 0.40 * (1.0 - blood_group_rarity)

        # Historical behavior
        logit += 1.10 * past_response_rate

        # Notification fatigue modulated by latent sensitivity
        logit += -0.32 * past_notifications_7d * float(d["latent_fatigue_sensitivity"])

        # Time-of-day penalty for off-hours (22:00 to 06:00) modulated by night availability
        if hour >= 22 or hour < 6:
            logit += -1.10 * (1.0 - float(d["latent_night_availability"]))

        # Unobserved intrinsic donor responsiveness
        logit += float(d["latent_base_responsiveness"])

        # Stochastic noise (logistic disturbance)
        # Difference of two standard Gumbel variables is standard Logistic
        g1, g2 = rng.gumbel(0, 1, size=2)
        noise = 0.35 * (g1 - g2)
        logit += noise

        prob = 1.0 / (1.0 + np.exp(-logit))
        responded = 1 if rng.random() < prob else 0

        interactions.append(
            {
                "interaction_id": f"SYNTH-INT-{j:07d}",
                "timestamp": timestamp.isoformat(),
                "donor_id": d["donor_id"],
                # --- PRE-NOTIFICATION FEATURES ONLY ---
                "distance_km": round(distance_km, 2),
                "travel_minutes": round(travel_minutes, 1)
                if not np.isnan(travel_minutes)
                else None,
                "days_since_last_donation": round(days_since_last_donation, 1),
                "donations_last_12m": donations_last_12m,
                "past_response_rate": round(past_response_rate, 3),
                "past_notifications_7d": past_notifications_7d,
                "hour_of_day": hour,
                "day_of_week": day_of_week,
                "urgency": urgency,
                "units_needed": units_needed,
                "blood_group_rarity": round(blood_group_rarity, 4),
                # --- TARGET LABEL ---
                "responded": responded,
            }
        )

    df = pd.DataFrame(interactions)
    df.sort_values(by="timestamp", inplace=True)
    df.reset_index(drop=True, inplace=True)

    metadata = {
        "dataset_name": "raktsetu_synthetic_donor_interactions",
        "data_type": "synthetic",
        "seed": seed,
        "n_donors": n_donors,
        "n_records": len(df),
        "response_rate": float(df["responded"].mean()),
        "generated_at": datetime.now(UTC).isoformat(),
        "disclaimer": "100% synthetically generated for RaktSetu ML training. Contains no real donor data.",
    }

    return df, metadata


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate synthetic donor-request interaction data."
    )
    parser.add_argument("--seed", type=int, default=42, help="Random seed for reproducibility.")
    parser.add_argument(
        "--n-donors", type=int, default=1500, help="Number of distinct latent donors."
    )
    parser.add_argument(
        "--n-interactions", type=int, default=25000, help="Number of interaction rows."
    )
    parser.add_argument(
        "--output-csv",
        type=Path,
        default=Path("training/data/synthetic_donor_interactions.csv"),
        help="Path for saving output CSV.",
    )
    args = parser.parse_args()

    args.output_csv.parent.mkdir(parents=True, exist_ok=True)

    print(
        f"[SYNTHETIC] Generating {args.n_interactions} interaction events from {args.n_donors} donors (seed={args.seed})..."
    )
    df, meta = generate_synthetic_data(
        n_donors=args.n_donors,
        n_interactions=args.n_interactions,
        seed=args.seed,
    )

    df.to_csv(args.output_csv, index=False)
    print(
        f"[SYNTHETIC] Saved dataset to {args.output_csv} (rows: {len(df)}, response rate: {meta['response_rate']:.3%})"
    )


if __name__ == "__main__":
    main()
