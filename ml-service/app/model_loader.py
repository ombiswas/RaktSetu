"""Model loading, validation, and inference manager."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

from app.config import settings
from app.schemas import DonorFeatureRow, PredictionItem


class UnknownSchemaError(ValueError):
    """Raised when an unsupported feature schema version is requested."""

    def __init__(self, schema_version: str):
        super().__init__(f"Unknown or unsupported feature schema version: '{schema_version}'")
        self.schema_version = schema_version


class ModelManager:
    """Manages model artifacts in memory."""

    def __init__(self, artifacts_dir: Path | None = None):
        self.artifacts_dir = artifacts_dir or settings.artifacts_dir
        self._models: dict[str, Any] = {}
        self._metadata: dict[str, dict[str, Any]] = {}
        self._is_loaded = False

    @property
    def is_loaded(self) -> bool:
        return self._is_loaded

    def load_artifacts(self) -> None:
        """Load trained model artifacts and associated metadata from disk."""
        self._models.clear()
        self._metadata.clear()

        for schema_ver in settings.supported_schemas:
            artifact_file = self.artifacts_dir / f"response-{schema_ver}.joblib"
            metadata_file = self.artifacts_dir / f"response-{schema_ver}.json"

            if artifact_file.exists() and metadata_file.exists():
                print(f"[ModelManager] Loading model from {artifact_file}...")
                model = joblib.load(artifact_file)
                meta = json.loads(metadata_file.read_text(encoding="utf-8"))
                self._models[schema_ver] = model
                self._metadata[schema_ver] = meta

        self._is_loaded = len(self._models) > 0
        print(f"[ModelManager] Loaded {len(self._models)} model(s). is_loaded={self._is_loaded}")

    def get_metadata(self, schema_version: str = "v1") -> dict[str, Any] | None:
        return self._metadata.get(schema_version)

    def get_all_metadata(self) -> list[dict[str, Any]]:
        return list(self._metadata.values())

    def predict_response(
        self,
        schema_version: str,
        instances: list[DonorFeatureRow],
    ) -> list[PredictionItem]:
        """Validate schema version, construct DataFrame, and compute calibrated probabilities."""
        if schema_version not in settings.supported_schemas or schema_version not in self._models:
            raise UnknownSchemaError(schema_version)

        model = self._models[schema_version]

        # Extract features into DataFrame matching preprocessor schema
        rows = [row.model_dump(exclude={"donor_id"}) for row in instances]
        df = pd.DataFrame(rows)

        # Get calibrated probabilities for positive class (responded = 1)
        probabilities = model.predict_proba(df)[:, 1]

        predictions: list[PredictionItem] = []
        for i, row in enumerate(instances):
            prob = float(round(probabilities[i], 4))
            predictions.append(
                PredictionItem(
                    donor_id=row.donor_id,
                    probability=prob,
                    calibrated=True,
                )
            )

        return predictions


model_manager = ModelManager()
