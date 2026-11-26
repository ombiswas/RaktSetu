"""Synthetic daily demand generation and time series evaluation for RaktSetu."""

from __future__ import annotations

import numpy as np
import pandas as pd

BLOOD_GROUPS = ["O-", "O+", "B-", "B+", "A-", "A+", "AB-", "AB+"]

# Base demand scale reflecting population prevalence
BASE_DEMAND = {
    "O+": 35.0,
    "O-": 8.0,
    "B+": 32.0,
    "B-": 6.0,
    "A+": 24.0,
    "A-": 5.0,
    "AB+": 9.0,
    "AB-": 2.5,
}

# Day-of-week multipliers (0=Mon, 6=Sun: mid-week peak, weekend elective lull)
DOW_EFFECT = {
    0: 1.10,  # Mon
    1: 1.15,  # Tue
    2: 1.12,  # Wed
    3: 1.08,  # Thu
    4: 1.05,  # Fri
    5: 0.75,  # Sat (lower scheduled surgeries)
    6: 0.70,  # Sun
}


def generate_synthetic_demand_series(
    start_date: str = "2024-01-01",
    days: int = 365,
    seed: int = 42,
) -> pd.DataFrame:
    """Generate daily blood demand by group with trend, weekly seasonality, noise & spikes.

    All returned data is synthetic.
    """
    rng = np.random.default_rng(seed)
    date_index = pd.date_range(start=start_date, periods=days, freq="D")
    records = []

    for bg in BLOOD_GROUPS:
        base = BASE_DEMAND[bg]
        # Slight upward linear trend (e.g. 5% growth over the period)
        trend = np.linspace(1.0, 1.08, days)

        for i, dt in enumerate(date_index):
            dow = dt.dayofweek
            seasonal = DOW_EFFECT[dow]

            # Poisson-distributed baseline demand
            expected = base * trend[i] * seasonal
            demand = float(rng.poisson(lam=max(0.1, expected)))

            # Occasional emergency spike (e.g., mass casualty or trauma, ~2% probability)
            is_spike = rng.random() < 0.02
            if is_spike:
                spike_units = rng.integers(10, 30)
                demand += spike_units

            records.append(
                {
                    "date": dt.strftime("%Y-%m-%d"),
                    "blood_group": bg,
                    "demand": int(demand),
                    "is_synthetic": True,
                }
            )

    return pd.DataFrame(records)


def compute_forecast_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float | None]:
    """Compute MAE, RMSE, and MAPE (MAPE computed only where demand is not near zero)."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)

    if len(y_true) == 0:
        return {"mae": 0.0, "rmse": 0.0, "mape": None}

    errors = y_true - y_pred
    mae = float(np.mean(np.abs(errors)))
    rmse = float(np.sqrt(np.mean(errors**2)))

    # Only compute MAPE on indices where y_true is not near zero (threshold >= 3.0 units)
    non_zero_mask = y_true >= 3.0
    if np.sum(non_zero_mask) >= 3:
        mape = float(np.mean(np.abs(errors[non_zero_mask] / y_true[non_zero_mask])) * 100.0)
    else:
        mape = None

    return {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "mape": round(mape, 2) if mape is not None else None,
    }
