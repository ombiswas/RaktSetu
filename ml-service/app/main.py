"""FastAPI application entry point for RaktSetu ML Service."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import settings
from app.model_loader import model_manager


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Lifespan event handler: loads model artifacts once at service startup."""
    print(f"[*] Starting {settings.service_name} v{settings.service_version}...")
    model_manager.load_artifacts()
    yield
    print(f"[*] Shutting down {settings.service_name}...")


app = FastAPI(
    title="RaktSetu ML Service",
    description=(
        "Emergency blood donor matching & response probability prediction service. "
        "Evaluates pre-notification donor engagement features using calibrated ensemble models."
    ),
    version=settings.service_version,
    lifespan=lifespan,
    docs_url="/docs",
    openapi_url="/openapi.json",
)

# Standard permissive CORS for internal microservice communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=False,
    )
