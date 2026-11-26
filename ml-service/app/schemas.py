"""Pydantic v2 schemas for request and response validation in RaktSetu ML Service."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class DonorFeatureRow(BaseModel):
    """Pre-notification features observed before dispatching notification to candidate donor."""

    model_config = ConfigDict(extra="forbid")

    donor_id: str | None = Field(default=None, description="Optional donor identifier")
    distance_km: float = Field(
        ..., ge=0.0, le=500.0, description="Haversine or road distance in km"
    )
    travel_minutes: float | None = Field(
        default=None, ge=0.0, le=1440.0, description="Estimated travel time in minutes, nullable"
    )
    days_since_last_donation: float = Field(
        ..., ge=0.0, le=5000.0, description="Elapsed days since most recent donation"
    )
    donations_last_12m: int = Field(
        ..., ge=0, le=20, description="Total verified donations in trailing 12 months"
    )
    past_response_rate: float = Field(
        ..., ge=0.0, le=1.0, description="Historical response acceptance rate [0.0, 1.0]"
    )
    past_notifications_7d: int = Field(
        ..., ge=0, le=50, description="Number of notifications received in preceding 7 days"
    )
    hour_of_day: int = Field(..., ge=0, le=23, description="Hour of request dispatch (0-23)")
    day_of_week: int = Field(..., ge=0, le=6, description="Day of week (0=Monday, 6=Sunday)")
    urgency: Literal["critical", "urgent", "standard"] = Field(
        ..., description="Clinical urgency tier of blood request"
    )
    units_needed: int = Field(..., ge=1, le=50, description="Requested units of blood component")
    blood_group_rarity: float = Field(
        ..., ge=0.0, le=1.0, description="Blood group rarity frequency fraction"
    )


class PredictRequest(BaseModel):
    """Inference payload containing feature schema version and batch of donor instances."""

    model_config = ConfigDict(extra="forbid")

    schema_version: str = Field(..., description="Feature schema version (e.g., 'v1')")
    instances: list[DonorFeatureRow] = Field(
        ..., min_length=1, max_length=1000, description="Batch of candidate donor feature rows"
    )


class PredictionItem(BaseModel):
    """Inference output for an individual candidate donor."""

    donor_id: str | None = None
    probability: float = Field(
        ..., ge=0.0, le=1.0, description="Predicted calibrated probability of response"
    )
    calibrated: bool = Field(
        default=True, description="Whether probability calibration was applied"
    )


class PredictResponse(BaseModel):
    """Batch prediction response containing model version, schema version, and scores."""

    model_version: str
    feature_schema_version: str
    predictions: list[PredictionItem]


class HealthResponse(BaseModel):
    """Healthcheck endpoint response."""

    status: str
    service: str
    version: str
    model_loaded: bool


class ModelMetadata(BaseModel):
    """Metadata describing trained model artifacts."""

    model_name: str
    model_version: str
    feature_schema_version: str
    data_seed: int
    trained_at: str
    features: dict[str, list[str]]
    metrics: dict[str, Any]
    calibration_method: str


class ModelsResponse(BaseModel):
    """Active and available models response."""

    models: list[ModelMetadata]


class DailyDemandPoint(BaseModel):
    """Historical daily demand point."""

    model_config = ConfigDict(extra="forbid")

    date: str = Field(..., description="Date string YYYY-MM-DD")
    demand: float = Field(..., ge=0.0, description="Demand units count")


class ForecastHorizonPoint(BaseModel):
    """Single date point prediction in the forecasted horizon."""

    date: str = Field(..., description="Target forecast date YYYY-MM-DD")
    predicted_demand: float = Field(..., ge=0.0, description="Projected demand units")
    lower_bound: float | None = Field(
        default=None, ge=0.0, description="Lower prediction interval (95%)"
    )
    upper_bound: float | None = Field(
        default=None, ge=0.0, description="Upper prediction interval (95%)"
    )


class ForecastMetrics(BaseModel):
    """Rolling-origin evaluation metrics."""

    mae: float = Field(..., description="Mean Absolute Error")
    rmse: float = Field(..., description="Root Mean Squared Error")
    mape: float | None = Field(
        default=None, description="Mean Absolute Percentage Error (null if demand near zero)"
    )


class GroupForecastResult(BaseModel):
    """Forecast result for a specific blood group."""

    blood_group: str = Field(..., description="Blood group code (e.g. O+, A-)")
    model_name: str = Field(
        ..., description="Name of the algorithm used (e.g. xgboost, sarima, seasonal-naive)"
    )
    metrics: ForecastMetrics
    forecast: list[ForecastHorizonPoint]


class ForecastRequest(BaseModel):
    """Demand forecasting request payload."""

    model_config = ConfigDict(extra="forbid")

    horizon_days: int = Field(default=7, ge=1, le=30, description="Forecast horizon in days")
    model_preference: Literal["xgboost", "sarima", "seasonal-naive", "auto"] = Field(
        default="auto", description="Preferred forecasting model"
    )
    history: dict[str, list[DailyDemandPoint]] = Field(
        ..., description="Historical demand series keyed by blood group"
    )


class ForecastResponse(BaseModel):
    """Forecast response containing results per blood group."""

    model_version: str = Field(default="forecasting-v1")
    generated_at: str
    results: list[GroupForecastResult]
