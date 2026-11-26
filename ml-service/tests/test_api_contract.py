"""API contract and integration tests for RaktSetu ML Service endpoints."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.model_loader import model_manager
from training.generate_data import generate_synthetic_data
from training.train_response import train_and_calibrate

AUTH_HEADER = {"X-Internal-Key": settings.internal_api_key}


@pytest.fixture(scope="session", autouse=True)
def ensure_model_is_trained_for_tests() -> None:
    """Train and register a fast calibrated test model if none is already loaded."""
    if not model_manager.is_loaded:
        df, _ = generate_synthetic_data(n_donors=80, n_interactions=500, seed=42)
        model, metadata, _ = train_and_calibrate(df=df, seed=42, schema_version="v1")
        model_manager._models["v1"] = model
        model_manager._metadata["v1"] = metadata
        model_manager._is_loaded = True


@pytest.fixture
def client() -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "raktsetu-ml-service"
    assert data["model_loaded"] is True
    assert "version" in data


def test_list_models_unauthorized_without_key(client: TestClient) -> None:
    response = client.get("/v1/models")
    assert response.status_code == 401
    assert "Missing X-Internal-Key" in response.json()["detail"]


def test_list_models_unauthorized_with_wrong_key(client: TestClient) -> None:
    response = client.get("/v1/models", headers={"X-Internal-Key": "wrong-secret"})
    assert response.status_code == 401
    assert "Invalid X-Internal-Key" in response.json()["detail"]


def test_list_models_authorized(client: TestClient) -> None:
    response = client.get("/v1/models", headers=AUTH_HEADER)
    assert response.status_code == 200
    data = response.json()
    assert "models" in data
    assert len(data["models"]) >= 1
    m = data["models"][0]
    assert m["feature_schema_version"] == "v1"
    assert "metrics" in m
    assert "roc_auc" in m["metrics"]


def test_predict_response_rejects_unknown_schema_version_with_422(client: TestClient) -> None:
    payload = {
        "schema_version": "unknown_schema_v999",
        "instances": [
            {
                "distance_km": 5.0,
                "travel_minutes": 15.0,
                "days_since_last_donation": 90.0,
                "donations_last_12m": 1,
                "past_response_rate": 0.5,
                "past_notifications_7d": 1,
                "hour_of_day": 14,
                "day_of_week": 2,
                "urgency": "urgent",
                "units_needed": 2,
                "blood_group_rarity": 0.05,
            }
        ],
    }
    response = client.post("/v1/predict/response", json=payload, headers=AUTH_HEADER)
    assert response.status_code == 422
    assert "Unknown or unsupported feature schema version" in response.json()["detail"]


def test_predict_response_unauthorized_without_key(client: TestClient) -> None:
    payload = {
        "schema_version": "v1",
        "instances": [
            {
                "distance_km": 5.0,
                "days_since_last_donation": 90.0,
                "donations_last_12m": 1,
                "past_response_rate": 0.5,
                "past_notifications_7d": 1,
                "hour_of_day": 14,
                "day_of_week": 2,
                "urgency": "urgent",
                "units_needed": 2,
                "blood_group_rarity": 0.05,
            }
        ],
    }
    response = client.post("/v1/predict/response", json=payload)
    assert response.status_code == 401


def test_predict_response_batch_success(client: TestClient) -> None:
    payload = {
        "schema_version": "v1",
        "instances": [
            {
                "donor_id": "SYNTH-D1",
                "distance_km": 2.5,
                "travel_minutes": 8.0,
                "days_since_last_donation": 120.0,
                "donations_last_12m": 3,
                "past_response_rate": 0.9,
                "past_notifications_7d": 0,
                "hour_of_day": 10,
                "day_of_week": 2,
                "urgency": "critical",
                "units_needed": 2,
                "blood_group_rarity": 0.02,
            },
            {
                "donor_id": "SYNTH-D2",
                "distance_km": 28.0,
                "travel_minutes": None,  # test nullable travel minutes handling
                "days_since_last_donation": 60.0,
                "donations_last_12m": 0,
                "past_response_rate": 0.1,
                "past_notifications_7d": 5,
                "hour_of_day": 2,
                "day_of_week": 6,
                "urgency": "standard",
                "units_needed": 1,
                "blood_group_rarity": 0.38,
            },
        ],
    }
    response = client.post("/v1/predict/response", json=payload, headers=AUTH_HEADER)
    assert response.status_code == 200
    data = response.json()

    assert data["feature_schema_version"] == "v1"
    assert "model_version" in data
    assert len(data["predictions"]) == 2

    p1 = data["predictions"][0]
    p2 = data["predictions"][1]

    assert p1["donor_id"] == "SYNTH-D1"
    assert 0.0 <= p1["probability"] <= 1.0
    assert p1["calibrated"] is True

    assert p2["donor_id"] == "SYNTH-D2"
    assert 0.0 <= p2["probability"] <= 1.0
    assert p2["calibrated"] is True

    # Higher engagement, closer distance and critical urgency should yield higher response probability
    assert p1["probability"] > p2["probability"]
