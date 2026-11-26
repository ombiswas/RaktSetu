"""FastAPI route definitions for RaktSetu ML Service."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.security import verify_internal_api_key
from app.config import settings
from app.model_loader import UnknownSchemaError, model_manager
from app.schemas import (
    HealthResponse,
    ModelsResponse,
    PredictRequest,
    PredictResponse,
)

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
