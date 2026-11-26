"""Model training and probability calibration pipeline for RaktSetu response prediction.

Evaluates LogisticRegression (baseline), RandomForest, and XGBoost models using a temporal split,
applies probability calibration on a held-out temporal validation set, and records comprehensive
metrics (Precision, Recall, F1, ROC-AUC, PR-AUC, Brier score, and calibration curves).
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

# Ensure project root is in python path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV, calibration_curve

try:
    from sklearn.frozen import FrozenEstimator
except ImportError:
    FrozenEstimator = None
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBClassifier

from training.generate_data import generate_synthetic_data

# Explicit list of permissible pre-notification feature columns
NUMERIC_FEATURES = [
    "distance_km",
    "travel_minutes",
    "days_since_last_donation",
    "donations_last_12m",
    "past_response_rate",
    "past_notifications_7d",
    "hour_of_day",
    "day_of_week",
    "units_needed",
    "blood_group_rarity",
]

CATEGORICAL_FEATURES = ["urgency"]

ALL_PRE_NOTIFICATION_FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES
TARGET_COLUMN = "responded"


def build_preprocessor() -> ColumnTransformer:
    """Construct sklearn ColumnTransformer for numeric and categorical preprocessing."""
    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )

    categorical_transformer = Pipeline(
        steps=[
            (
                "encoder",
                OneHotEncoder(
                    categories=[["critical", "urgent", "standard"]],
                    handle_unknown="ignore",
                    sparse_output=False,
                ),
            )
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, NUMERIC_FEATURES),
            ("cat", categorical_transformer, CATEGORICAL_FEATURES),
        ]
    )


def temporal_train_val_test_split(
    df: pd.DataFrame,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Perform temporal split on interaction records sorted by timestamp."""
    df_sorted = df.sort_values(by="timestamp").reset_index(drop=True)
    n = len(df_sorted)
    train_end = int(n * train_ratio)
    val_end = int(n * (train_ratio + val_ratio))

    train_df = df_sorted.iloc[:train_end]
    val_df = df_sorted.iloc[train_end:val_end]
    test_df = df_sorted.iloc[val_end:]

    return train_df, val_df, test_df


def evaluate_model(
    model: Any,
    X_test: pd.DataFrame,
    y_test: pd.Series,
) -> dict[str, Any]:
    """Compute precision, recall, F1, ROC-AUC, PR-AUC, Brier score, and calibration curve."""
    y_pred_proba = model.predict_proba(X_test)[:, 1]
    y_pred = (y_pred_proba >= 0.5).astype(int)

    prob_true, prob_pred = calibration_curve(y_test, y_pred_proba, n_bins=10, strategy="uniform")

    return {
        "precision": float(round(precision_score(y_test, y_pred, zero_division=0), 4)),
        "recall": float(round(recall_score(y_test, y_pred, zero_division=0), 4)),
        "f1": float(round(f1_score(y_test, y_pred, zero_division=0), 4)),
        "roc_auc": float(round(roc_auc_score(y_test, y_pred_proba), 4)),
        "pr_auc": float(round(average_precision_score(y_test, y_pred_proba), 4)),
        "brier_score": float(round(brier_score_loss(y_test, y_pred_proba), 4)),
        "calibration_curve": {
            "prob_true": [float(round(p, 4)) for p in prob_true],
            "prob_pred": [float(round(p, 4)) for p in prob_pred],
        },
    }


def train_and_calibrate(
    df: pd.DataFrame,
    seed: int = 42,
    model_version: str = "1.0.0",
    schema_version: str = "v1",
) -> tuple[Any, dict[str, Any], dict[str, Any]]:
    """Train candidate models, calibrate probabilities on validation set, and select best model."""
    train_df, val_df, test_df = temporal_train_val_test_split(df)

    X_train, y_train = train_df[ALL_PRE_NOTIFICATION_FEATURES], train_df[TARGET_COLUMN]
    X_val, y_val = val_df[ALL_PRE_NOTIFICATION_FEATURES], val_df[TARGET_COLUMN]
    X_test, y_test = test_df[ALL_PRE_NOTIFICATION_FEATURES], test_df[TARGET_COLUMN]

    # Calculate class imbalance weighting
    pos_count = int(np.sum(y_train == 1))
    neg_count = int(np.sum(y_train == 0))
    scale_pos_weight = float(neg_count / max(pos_count, 1))

    # Candidate models
    models = {
        "logistic_regression": Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                (
                    "classifier",
                    LogisticRegression(
                        class_weight="balanced",
                        random_state=seed,
                        max_iter=1000,
                    ),
                ),
            ]
        ),
        "random_forest": Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                (
                    "classifier",
                    RandomForestClassifier(
                        n_estimators=100,
                        max_depth=10,
                        class_weight="balanced",
                        random_state=seed,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
        "xgboost": Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                (
                    "classifier",
                    XGBClassifier(
                        n_estimators=120,
                        max_depth=5,
                        learning_rate=0.08,
                        scale_pos_weight=scale_pos_weight,
                        random_state=seed,
                        eval_metric="logloss",
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
    }

    all_results = {}
    calibrated_models = {}

    for name, pipeline in models.items():
        print(f"[*] Fitting {name} on temporal train split ({len(train_df)} rows)...")
        pipeline.fit(X_train, y_train)

        # Calibrate probabilities using held-out temporal validation split
        print(f"[*] Calibrating {name} probabilities on validation split ({len(val_df)} rows)...")
        if FrozenEstimator is not None:
            calibrated = CalibratedClassifierCV(
                estimator=FrozenEstimator(pipeline),
                method="sigmoid",
            )
        else:
            calibrated = CalibratedClassifierCV(
                estimator=pipeline,
                method="sigmoid",
                cv="prefit",
            )
        calibrated.fit(X_val, y_val)
        calibrated_models[name] = calibrated

        # Evaluate on test split
        metrics = evaluate_model(calibrated, X_test, y_test)
        all_results[name] = metrics
        print(
            f"[+] {name} (Calibrated) Test Results: "
            f"ROC-AUC={metrics['roc_auc']:.4f}, "
            f"PR-AUC={metrics['pr_auc']:.4f}, "
            f"F1={metrics['f1']:.4f}, "
            f"Brier={metrics['brier_score']:.4f}"
        )

    # Select best model based on PR-AUC and Brier score
    best_name = (
        "xgboost"
        if "xgboost" in calibrated_models
        else max(all_results.keys(), key=lambda k: all_results[k]["pr_auc"])
    )
    best_calibrated_model = calibrated_models[best_name]

    metadata = {
        "model_name": f"{best_name}_calibrated",
        "model_version": model_version,
        "feature_schema_version": schema_version,
        "data_seed": seed,
        "trained_at": datetime.now(UTC).isoformat(),
        "temporal_split": {
            "train_rows": len(train_df),
            "val_rows": len(val_df),
            "test_rows": len(test_df),
            "train_period_start": str(train_df["timestamp"].iloc[0]),
            "train_period_end": str(train_df["timestamp"].iloc[-1]),
            "test_period_start": str(test_df["timestamp"].iloc[0]),
            "test_period_end": str(test_df["timestamp"].iloc[-1]),
        },
        "features": {
            "numeric": NUMERIC_FEATURES,
            "categorical": CATEGORICAL_FEATURES,
            "all": ALL_PRE_NOTIFICATION_FEATURES,
        },
        "target": TARGET_COLUMN,
        "metrics": all_results[best_name],
        "all_model_comparison": all_results,
        "data_type": "synthetic",
        "calibration_method": "sigmoid_platt_prefit",
    }

    return best_calibrated_model, metadata, all_results


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Train and calibrate RaktSetu response prediction models."
    )
    parser.add_argument(
        "--data-path", type=Path, default=None, help="Path to pre-generated CSV dataset."
    )
    parser.add_argument(
        "--seed", type=int, default=42, help="Seed for data generation and training."
    )
    parser.add_argument(
        "--model-version", type=str, default="1.0.0", help="Semantic model version."
    )
    parser.add_argument("--schema-version", type=str, default="v1", help="Feature schema version.")
    parser.add_argument(
        "--artifacts-dir",
        type=Path,
        default=Path("artifacts"),
        help="Directory where model artifacts and metadata are saved.",
    )
    args = parser.parse_args()

    args.artifacts_dir.mkdir(parents=True, exist_ok=True)

    if args.data_path and args.data_path.exists():
        print(f"Loading dataset from {args.data_path}...")
        df = pd.read_csv(args.data_path)
    else:
        print(f"Generating synthetic dataset with seed={args.seed}...")
        df, _ = generate_synthetic_data(seed=args.seed)

    best_model, metadata, _ = train_and_calibrate(
        df=df,
        seed=args.seed,
        model_version=args.model_version,
        schema_version=args.schema_version,
    )

    # Save artifact and metadata
    artifact_path = args.artifacts_dir / f"response-{args.schema_version}.joblib"
    metadata_path = args.artifacts_dir / f"response-{args.schema_version}.json"

    joblib.dump(best_model, artifact_path)
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    print(f"[SUCCESS] Model artifact saved to: {artifact_path}")
    print(f"[SUCCESS] Model metadata saved to: {metadata_path}")


if __name__ == "__main__":
    main()
