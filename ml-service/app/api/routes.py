"""FastAPI route definitions for RaktSetu ML Service."""

import datetime

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, status

from app.api.security import verify_internal_api_key
from app.config import settings
from app.model_loader import UnknownSchemaError, model_manager
from app.schemas import (
    ForecastHorizonPoint,
    ForecastMetrics,
    ForecastRequest,
    ForecastResponse,
    GroupForecastResult,
    HealthResponse,
    ModelsResponse,
    PredictRequest,
    PredictResponse,
)
from training.forecasting_models import rolling_origin_evaluate

# HTTP 422 Unprocessable Content
HTTP_422_UNPROCESSABLE_CONTENT = 422

router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    tags=["System"],
    summary="Health check",
    description="Returns service status and whether model artifacts are loaded in memory.",
)
async def health_check() -> HealthResponse:
    return HealthResponse(
        status="healthy",
        service=settings.service_name,
        version=settings.service_version,
        model_loaded=model_manager.is_loaded,
    )


@router.get(
    "/v1/models",
    response_model=ModelsResponse,
    tags=["Models"],
    summary="List available ML models",
    description="Retrieves metadata and metrics for active loaded models. Requires internal authentication.",
)
async def list_models(
    _api_key: str = Depends(verify_internal_api_key),
) -> ModelsResponse:
    metadata_list = model_manager.get_all_metadata()
    return ModelsResponse(models=metadata_list)  # type: ignore[arg-type]


@router.post(
    "/v1/predict/response",
    response_model=PredictResponse,
    tags=["Inference"],
    summary="Predict donor response probabilities",
    description=(
        "Scores a batch of candidate donor pre-notification feature rows. "
        "Returns calibrated response probabilities per donor. "
        "Requires X-Internal-Key header."
    ),
)
async def predict_donor_response(
    request: PredictRequest,
    _api_key: str = Depends(verify_internal_api_key),
) -> PredictResponse:
    if request.schema_version not in settings.supported_schemas:
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unknown or unsupported feature schema version: '{request.schema_version}'. Supported: {settings.supported_schemas}",
        )

    try:
        predictions = model_manager.predict_response(
            schema_version=request.schema_version,
            instances=request.instances,
        )
    except UnknownSchemaError as exc:
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Inference error: {exc}",
        ) from exc

    meta = model_manager.get_metadata(request.schema_version)
    model_version = meta["model_version"] if meta else "1.0.0"

    return PredictResponse(
        model_version=model_version,
        feature_schema_version=request.schema_version,
        predictions=predictions,
    )


@router.post(
    "/v1/forecast",
    response_model=ForecastResponse,
    tags=["Forecasting"],
    summary="Forecast blood unit demand per blood group",
    description=(
        "Produces horizon demand forecasts using historical series. "
        "Supports seasonal-naive baseline, SARIMA, and XGBoost with rolling-origin evaluation. "
        "Requires X-Internal-Key header."
    ),
)
async def forecast_blood_demand(
    request: ForecastRequest,
    _api_key: str = Depends(verify_internal_api_key),
) -> ForecastResponse:
    group_results: list[GroupForecastResult] = []
    model_choice = request.model_preference

    for blood_group, history_points in request.history.items():
        if not history_points:
            continue

        # Sort history by date
        sorted_points = sorted(history_points, key=lambda x: x.date)
        dates = [pd.to_datetime(p.date) for p in sorted_points]
        demands = [p.demand for p in sorted_points]
        series = pd.Series(demands, index=dates)

        # Decide model to use
        chosen_model = model_choice
        if chosen_model == "auto":
            # If long series (>= 60 days), prefer xgboost; if >= 28 days, sarima; else seasonal-naive
            if len(series) >= 60:
                chosen_model = "xgboost"
            elif len(series) >= 28:
                chosen_model = "sarima"
            else:
                chosen_model = "seasonal-naive"

        try:
            forecaster, error_metrics = rolling_origin_evaluate(
                series=series,
                model_name=chosen_model,
                n_splits=3,
                horizon=min(request.horizon_days, 7),
            )
            points, lowers, uppers = forecaster.predict(horizon=request.horizon_days)
        except Exception:
            # Fall back to seasonal naive if model fails
            chosen_model = "seasonal-naive"
            forecaster, error_metrics = rolling_origin_evaluate(
                series=series,
                model_name="seasonal-naive",
                n_splits=2,
                horizon=min(request.horizon_days, 7),
            )
            points, lowers, uppers = forecaster.predict(horizon=request.horizon_days)

        last_date = dates[-1]
        forecast_points = []
        for i in range(request.horizon_days):
            target_date = last_date + pd.Timedelta(days=i + 1)
            forecast_points.append(
                ForecastHorizonPoint(
                    date=target_date.strftime("%Y-%m-%d"),
                    predicted_demand=round(float(points[i]), 2),
                    lower_bound=round(float(lowers[i]), 2) if lowers is not None else None,
                    upper_bound=round(float(uppers[i]), 2) if uppers is not None else None,
                )
            )

        group_results.append(
            GroupForecastResult(
                blood_group=blood_group,
                model_name=chosen_model,
                metrics=ForecastMetrics(
                    mae=error_metrics["mae"] or 0.0,
                    rmse=error_metrics["rmse"] or 0.0,
                    mape=error_metrics["mape"],
                ),
                forecast=forecast_points,
            )
        )

    return ForecastResponse(
        model_version="forecasting-v1",
        generated_at=datetime.datetime.now(datetime.UTC).isoformat(),
        results=group_results,
    )
