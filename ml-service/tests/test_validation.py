"""Tests for Pydantic v2 schemas and input validation rules."""

import pytest
from pydantic import ValidationError

from app.schemas import DonorFeatureRow, PredictRequest


def test_valid_donor_feature_row() -> None:
    """Ensure valid feature attributes pass validation."""
    row = DonorFeatureRow(
        donor_id="SYNTH-123",
        distance_km=4.8,
        travel_minutes=15.5,
        days_since_last_donation=90.0,
        donations_last_12m=1,
        past_response_rate=0.85,
        past_notifications_7d=0,
        hour_of_day=11,
        day_of_week=3,
        urgency="urgent",
        units_needed=2,
        blood_group_rarity=0.05,
    )
    assert row.distance_km == 4.8
    assert row.travel_minutes == 15.5
    assert row.urgency == "urgent"


def test_nullable_travel_minutes_is_allowed() -> None:
    """Ensure travel_minutes accepts None to accommodate routing fallback/timeout."""
    row = DonorFeatureRow(
        distance_km=10.0,
        travel_minutes=None,
        days_since_last_donation=60.0,
        donations_last_12m=0,
        past_response_rate=0.5,
        past_notifications_7d=2,
        hour_of_day=18,
        day_of_week=5,
        urgency="standard",
        units_needed=1,
        blood_group_rarity=0.30,
    )
    assert row.travel_minutes is None


def test_negative_distance_raises_validation_error() -> None:
    with pytest.raises(ValidationError) as exc:
        DonorFeatureRow(
            distance_km=-1.0,
            travel_minutes=10.0,
            days_since_last_donation=60.0,
            donations_last_12m=0,
            past_response_rate=0.5,
            past_notifications_7d=1,
            hour_of_day=12,
            day_of_week=1,
            urgency="standard",
            units_needed=1,
            blood_group_rarity=0.2,
        )
    assert "greater_than_equal" in str(exc.value)


def test_invalid_urgency_tier_raises_validation_error() -> None:
    with pytest.raises(ValidationError):
        DonorFeatureRow(
            distance_km=5.0,
            travel_minutes=10.0,
            days_since_last_donation=60.0,
            donations_last_12m=0,
            past_response_rate=0.5,
            past_notifications_7d=1,
            hour_of_day=12,
            day_of_week=1,
            urgency="emergency_now",  # invalid literal
            units_needed=1,
            blood_group_rarity=0.2,
        )


def test_out_of_bounds_probability_and_time_raise_validation_error() -> None:
    with pytest.raises(ValidationError):
        DonorFeatureRow(
            distance_km=5.0,
            travel_minutes=10.0,
            days_since_last_donation=60.0,
            donations_last_12m=0,
            past_response_rate=1.5,  # > 1.0
            past_notifications_7d=1,
            hour_of_day=25,  # > 23
            day_of_week=7,  # > 6
            urgency="standard",
            units_needed=0,  # < 1
            blood_group_rarity=1.5,
        )


def test_extra_fields_forbidden() -> None:
    """Extra unexpected fields must be rejected (extra='forbid')."""
    with pytest.raises(ValidationError):
        DonorFeatureRow(
            distance_km=5.0,
            travel_minutes=10.0,
            days_since_last_donation=60.0,
            donations_last_12m=0,
            past_response_rate=0.5,
            past_notifications_7d=1,
            hour_of_day=12,
            day_of_week=1,
            urgency="standard",
            units_needed=1,
            blood_group_rarity=0.2,
            unknown_extra_attribute="forbidden",  # type: ignore[call-arg]
        )


def test_predict_request_requires_non_empty_instances() -> None:
    with pytest.raises(ValidationError):
        PredictRequest(
            schema_version="v1",
            instances=[],
        )
