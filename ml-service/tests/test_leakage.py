"""Tests verifying strict zero data leakage for pre-notification features."""

import pytest

from app.schemas import DonorFeatureRow
from training.train_response import ALL_PRE_NOTIFICATION_FEATURES

FORBIDDEN_POST_RESPONSE_PATTERNS = [
    "responded",
    "response_time",
    "response_delay",
    "accepted",
    "declined",
    "rejected",
    "donated",
    "donation_id",
    "arrival_time",
    "arrived",
    "feedback",
    "rating",
    "cancellation_reason",
    "actual_travel",
    "completed_at",
    "hospital_verified",
    "units_donated",
]


def assert_no_feature_leakage(features: list[str]) -> None:
    """Assert that none of the features match or contain forbidden post-response patterns."""
    for feature in features:
        feat_lower = feature.lower()
        for pattern in FORBIDDEN_POST_RESPONSE_PATTERNS:
            if pattern in feat_lower:
                raise AssertionError(
                    f"Leakage detected! Feature '{feature}' matches forbidden post-response pattern '{pattern}'."
                )


def test_no_forbidden_features_in_training_feature_set() -> None:
    """Verify that none of the training features intersect with forbidden post-response outcomes."""
    assert_no_feature_leakage(ALL_PRE_NOTIFICATION_FEATURES)


def test_no_forbidden_fields_in_pydantic_schema() -> None:
    """Verify that the API inference schema contains only pre-notification attributes."""
    schema_fields = list(DonorFeatureRow.model_fields.keys())
    assert_no_feature_leakage(schema_fields)


def test_leakage_assertion_triggers_on_forbidden_feature() -> None:
    """Ensure the leakage verification logic genuinely detects any hypothetical injected post-response feature."""
    hypothetical_polluted_features = ALL_PRE_NOTIFICATION_FEATURES + ["response_time_seconds"]

    with pytest.raises(AssertionError, match="Leakage detected"):
        assert_no_feature_leakage(hypothetical_polluted_features)


def test_leakage_assertion_triggers_on_accepted_or_arrived() -> None:
    """Verify additional forbidden labels fail the leakage audit."""
    with pytest.raises(AssertionError, match="Leakage detected"):
        assert_no_feature_leakage(["donor_arrived_flag"])
