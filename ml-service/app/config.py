"""Configuration settings for RaktSetu ML Service."""

import os
from pathlib import Path

from pydantic import BaseModel, Field


class Settings(BaseModel):
    service_name: str = "raktsetu-ml-service"
    service_version: str = "1.0.0"
    internal_api_key: str = Field(
        default_factory=lambda: os.getenv("INTERNAL_API_KEY", "raktsetu-dev-internal-key-secure")
    )
    artifacts_dir: Path = Field(
        default_factory=lambda: Path(os.getenv("ARTIFACTS_DIR", "artifacts"))
    )
    supported_schemas: list[str] = Field(default_factory=lambda: ["v1"])
    default_schema_version: str = "v1"
    host: str = Field(default_factory=lambda: os.getenv("HOST", "0.0.0.0"))
    port: int = Field(default_factory=lambda: int(os.getenv("PORT", "7860")))


settings = Settings()
