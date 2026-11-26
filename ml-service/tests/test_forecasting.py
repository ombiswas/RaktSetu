"""Unit and contract tests for demand forecasting endpoints and models."""

from fastapi.testclient import TestClient

from app.main import app
from training.demand_generator import generate_synthetic_demand_series
from training.forecasting_models import (
    SarimaForecaster,
    SeasonalNaiveForecaster,
    XGBoostDemandForecaster,
    rolling_origin_evaluate,
)

client = TestClient(app)
VALID_API_KEY = "raktsetu-dev-internal-key-secure"
HEADERS = {"X-Internal-Key": VALID_API_KEY}


def test_synthetic_demand_generator_determinism():
    df1 = generate_synthetic_demand_series(days=30, seed=42)
    df2 = generate_synthetic_demand_series(days=30, seed=42)
    assert len(df1) == 30 * 8
    assert (df1["demand"] == df2["demand"]).all()
    assert (df1["is_synthetic"]).all()


def test_seasonal_naive_forecaster():
    df = generate_synthetic_demand_series(days=35, seed=42)
    series = df[df["blood_group"] == "O+"].set_index("date")["demand"]
    forecaster = SeasonalNaiveForecaster(season_length=7)
    forecaster.fit(series)
    point, lower, upper = forecaster.predict(horizon=7)

    assert len(point) == 7
    assert (point >= 0).all()
    assert (lower <= point).all()
    assert (upper >= point).all()


def test_sarima_forecaster():
    df = generate_synthetic_demand_series(days=35, seed=42)
    series = df[df["blood_group"] == "O+"].set_index("date")["demand"]
    forecaster = SarimaForecaster()
    forecaster.fit(series)
    point, lower, upper = forecaster.predict(horizon=7)

    assert len(point) == 7
    assert (point >= 0).all()
    assert (lower <= point).all()
    assert (upper >= point).all()


def test_xgboost_forecaster():
    df = generate_synthetic_demand_series(days=60, seed=42)
    series = df[df["blood_group"] == "O+"].set_index("date")["demand"]
    forecaster = XGBoostDemandForecaster()
    forecaster.fit(series)
    point, lower, upper = forecaster.predict(horizon=7)

    assert len(point) == 7
    assert (point >= 0).all()
    assert (lower <= point).all()
    assert (upper >= point).all()


def test_rolling_origin_evaluation():
    df = generate_synthetic_demand_series(days=45, seed=42)
    series = df[df["blood_group"] == "O+"].set_index("date")["demand"]
    _, metrics = rolling_origin_evaluate(series, model_name="seasonal-naive", n_splits=2, horizon=7)

    assert "mae" in metrics
    assert "rmse" in metrics
    assert metrics["mae"] >= 0.0
    assert metrics["rmse"] >= metrics["mae"]


def test_forecast_api_contract():
    df = generate_synthetic_demand_series(days=30, seed=42)
    o_pos = df[df["blood_group"] == "O+"]
    history_points = [{"date": r["date"], "demand": r["demand"]} for _, r in o_pos.iterrows()]

    payload = {
        "horizon_days": 7,
        "model_preference": "seasonal-naive",
        "history": {
            "O+": history_points,
        },
    }

    response = client.post("/v1/forecast", json=payload, headers=HEADERS)
    assert response.status_code == 200
    data = response.json()

    assert data["model_version"] == "forecasting-v1"
    assert len(data["results"]) == 1
    res = data["results"][0]
    assert res["blood_group"] == "O+"
    assert res["model_name"] == "seasonal-naive"
    assert len(res["forecast"]) == 7
    assert res["metrics"]["mae"] >= 0.0
