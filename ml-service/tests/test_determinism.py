"""Tests for determinism and repeatability with fixed random seeds."""

import pandas as pd

from app.model_loader import ModelManager
from app.schemas import DonorFeatureRow
from training.generate_data import generate_synthetic_data
from training.train_response import train_and_calibrate


def test_synthetic_data_generation_is_deterministic() -> None:
    """Ensure identical seed produces bitwise identical dataframes."""
    df1, meta1 = generate_synthetic_data(n_donors=50, n_interactions=200, seed=123)
    df2, meta2 = generate_synthetic_data(n_donors=50, n_interactions=200, seed=123)

    pd.testing.assert_frame_equal(df1, df2)
    assert meta1["seed"] == meta2["seed"]
    assert meta1["response_rate"] == meta2["response_rate"]


def test_different_seeds_produce_different_datasets() -> None:
    """Ensure distinct seeds yield different stochastic samples."""
    df1, _ = generate_synthetic_data(n_donors=50, n_interactions=200, seed=100)
    df2, _ = generate_synthetic_data(n_donors=50, n_interactions=200, seed=200)

    assert not df1["distance_km"].equals(df2["distance_km"])


def test_model_training_and_scoring_determinism() -> None:
    """Ensure fixed training seed yields identical calibrated inference probabilities."""
    df, _ = generate_synthetic_data(n_donors=100, n_interactions=600, seed=42)

    model1, _, _ = train_and_calibrate(df=df, seed=42)
    model2, _, _ = train_and_calibrate(df=df, seed=42)

    manager1 = ModelManager()
    manager1._models["v1"] = model1
    manager1._is_loaded = True

    manager2 = ModelManager()
    manager2._models["v1"] = model2
    manager2._is_loaded = True

    instances = [
        DonorFeatureRow(
            donor_id="D-1",
            distance_km=3.5,
            travel_minutes=12.0,
            days_since_last_donation=95.0,
            donations_last_12m=2,
            past_response_rate=0.75,
            past_notifications_7d=1,
            hour_of_day=14,
            day_of_week=2,
            urgency="critical",
            units_needed=2,
            blood_group_rarity=0.03,
        ),
        DonorFeatureRow(
            donor_id="D-2",
            distance_km=25.0,
            travel_minutes=None,  # test nullable travel minutes handling
            days_since_last_donation=180.0,
            donations_last_12m=0,
            past_response_rate=0.20,
            past_notifications_7d=4,
            hour_of_day=3,
            day_of_week=6,
            urgency="standard",
            units_needed=1,
            blood_group_rarity=0.35,
        ),
    ]

    preds1 = manager1.predict_response("v1", instances)
    preds2 = manager2.predict_response("v1", instances)

    assert len(preds1) == len(preds2) == 2
    for p1, p2 in zip(preds1, preds2, strict=True):
        assert p1.donor_id == p2.donor_id
        assert p1.probability == p2.probability
        assert p1.calibrated == p2.calibrated
