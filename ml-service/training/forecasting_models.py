"""Time series demand forecasting models: Seasonal-Naive, SARIMA, and XGBoost with lag features."""

from __future__ import annotations

import warnings
from typing import Any, Protocol

import numpy as np
import pandas as pd
import xgboost as xgb
from statsmodels.tsa.statespace.sarimax import SARIMAX

from training.demand_generator import compute_forecast_metrics


class DemandForecaster(Protocol):
    """Protocol for time series demand models."""

    def fit(self, series: pd.Series) -> None: ...
    def predict(self, horizon: int) -> tuple[np.ndarray, np.ndarray | None, np.ndarray | None]:
        """Returns (point_forecast, lower_bound, upper_bound)."""
        ...


class SeasonalNaiveForecaster:
    """Seasonal naive baseline: repeats the value from the same day of the prior week (lag 7)."""

    def __init__(self, season_length: int = 7):
        self.season_length = season_length
        self.last_season: np.ndarray = np.array([])
        self.residual_std: float = 1.0

    def fit(self, series: pd.Series) -> None:
        values = np.asarray(series.values, dtype=float)
        if len(values) < self.season_length:
            self.last_season = np.repeat(
                np.mean(values) if len(values) > 0 else 0.0, self.season_length
            )
            self.residual_std = 1.0
            return

        self.last_season = values[-self.season_length :]
        if len(values) > self.season_length:
            residuals = values[self.season_length :] - values[: -self.season_length]
            self.residual_std = float(max(0.5, np.std(residuals)))
        else:
            self.residual_std = 1.0

    def predict(self, horizon: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        preds = []
        for h in range(horizon):
            preds.append(self.last_season[h % self.season_length])
        point = np.maximum(0.0, np.array(preds))
        # 95% approx interval: +/- 1.96 * residual_std
        lower = np.maximum(0.0, point - 1.96 * self.residual_std)
        upper = point + 1.96 * self.residual_std
        return point, lower, upper


class SarimaForecaster:
    """SARIMA model using statsmodels (P=1, D=1, Q=0, s=7 with baseline d=0, p=1, q=1)."""

    def __init__(
        self,
        order: tuple[int, int, int] = (1, 0, 1),
        seasonal_order: tuple[int, int, int, int] = (1, 1, 0, 7),
    ):
        self.order = order
        self.seasonal_order = seasonal_order
        self.model_res: Any = None
        self.fallback = SeasonalNaiveForecaster(season_length=7)

    def fit(self, series: pd.Series) -> None:
        values = np.asarray(series.values, dtype=float)
        self.fallback.fit(series)

        if len(values) < 21:  # Not enough data for stable SARIMA seasonal differencing
            return

        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                model = SARIMAX(
                    values,
                    order=self.order,
                    seasonal_order=self.seasonal_order,
                    enforce_stationarity=False,
                    enforce_invertibility=False,
                )
                self.model_res = model.fit(disp=False, maxiter=50)
        except Exception:
            self.model_res = None

    def predict(self, horizon: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        if self.model_res is None:
            return self.fallback.predict(horizon)

        try:
            forecast_res = self.model_res.get_forecast(steps=horizon)
            point = np.maximum(0.0, np.asarray(forecast_res.predicted_mean, dtype=float))
            conf = forecast_res.conf_int(alpha=0.05)
            lower = np.maximum(0.0, np.asarray(conf[:, 0], dtype=float))
            upper = np.maximum(point, np.asarray(conf[:, 1], dtype=float))
            return point, lower, upper
        except Exception:
            return self.fallback.predict(horizon)


class XGBoostDemandForecaster:
    """XGBoost forecaster using lag features (1, 2, 7, 14), rolling mean, and calendar attributes."""

    def __init__(self, lags: tuple[int, ...] = (1, 2, 7, 14), rolling_window: int = 7):
        self.lags = lags
        self.rolling_window = rolling_window
        self.model = xgb.XGBRegressor(
            n_estimators=100,
            max_depth=3,
            learning_rate=0.05,
            objective="reg:squarederror",
            random_state=42,
        )
        self.fitted_history: list[float] = []
        self.last_dates: list[pd.Timestamp] = []
        self.residual_std: float = 1.0
        self.fallback = SeasonalNaiveForecaster(season_length=7)

    def _build_features(self, series: pd.Series) -> tuple[pd.DataFrame, pd.Series]:
        df = pd.DataFrame({"demand": series.values}, index=pd.to_datetime(series.index))
        # Calendar features
        df["dow"] = df.index.dayofweek
        df["day"] = df.index.day
        df["is_weekend"] = df["dow"].isin([5, 6]).astype(int)

        for lag in self.lags:
            df[f"lag_{lag}"] = df["demand"].shift(lag)

        df["rolling_mean_7"] = df["demand"].shift(1).rolling(self.rolling_window).mean()
        df = df.dropna()

        feature_cols = (
            ["dow", "day", "is_weekend"] + [f"lag_{lag}" for lag in self.lags] + ["rolling_mean_7"]
        )
        return df[feature_cols], df["demand"]

    def fit(self, series: pd.Series) -> None:
        self.fallback.fit(series)
        self.fitted_history = list(series.values)
        self.last_dates = list(pd.to_datetime(series.index))

        if len(series) < max(self.lags) + self.rolling_window + 7:
            return

        try:
            X, y = self._build_features(series)
            if len(X) < 10:
                return
            self.model.fit(X, y)
            preds = self.model.predict(X)
            self.residual_std = float(max(0.5, np.std(y.values - preds)))
        except Exception:
            self.residual_std = 1.0

    def predict(self, horizon: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        if len(self.fitted_history) < max(self.lags) + self.rolling_window + 7:
            return self.fallback.predict(horizon)

        try:
            history = list(self.fitted_history)
            current_date = self.last_dates[-1]
            point_preds = []

            for _ in range(horizon):
                current_date = current_date + pd.Timedelta(days=1)
                dow = current_date.dayofweek
                day = current_date.day
                is_weekend = 1 if dow in [5, 6] else 0

                feat_dict = {
                    "dow": dow,
                    "day": day,
                    "is_weekend": is_weekend,
                }
                for lag in self.lags:
                    feat_dict[f"lag_{lag}"] = history[-lag]

                feat_dict["rolling_mean_7"] = float(np.mean(history[-self.rolling_window :]))

                X_row = pd.DataFrame([feat_dict])
                next_pred = float(self.model.predict(X_row)[0])
                next_pred = max(0.0, next_pred)
                point_preds.append(next_pred)
                history.append(next_pred)

            point = np.array(point_preds)
            lower = np.maximum(0.0, point - 1.96 * self.residual_std)
            upper = point + 1.96 * self.residual_std
            return point, lower, upper
        except Exception:
            return self.fallback.predict(horizon)


def rolling_origin_evaluate(
    series: pd.Series,
    model_name: str,
    n_splits: int = 4,
    horizon: int = 7,
) -> tuple[DemandForecaster, dict[str, float | None]]:
    """Evaluates time series model using rolling-origin backtesting.

    Returns (fitted_on_full_data_model, error_metrics).
    """
    total_len = len(series)
    min_train_len = 35  # at least 5 weeks
    if total_len < min_train_len + horizon:
        # Not enough data for multiple splits, fit on whatever is available
        forecaster: DemandForecaster
        if model_name == "xgboost":
            forecaster = XGBoostDemandForecaster()
        elif model_name == "sarima":
            forecaster = SarimaForecaster()
        else:
            forecaster = SeasonalNaiveForecaster()

        forecaster.fit(series)
        return forecaster, {"mae": 0.0, "rmse": 0.0, "mape": None}

    all_y_true = []
    all_y_pred = []

    split_step = max(1, (total_len - min_train_len - horizon) // n_splits)
    origins = [min_train_len + i * split_step for i in range(n_splits)]

    for origin in origins:
        if origin + horizon > total_len:
            break
        train_sub = series.iloc[:origin]
        test_sub = series.iloc[origin : origin + horizon]

        f: DemandForecaster
        if model_name == "xgboost":
            f = XGBoostDemandForecaster()
        elif model_name == "sarima":
            f = SarimaForecaster()
        else:
            f = SeasonalNaiveForecaster()

        f.fit(train_sub)
        p, _, _ = f.predict(horizon=len(test_sub))

        all_y_true.extend(test_sub.values)
        all_y_pred.extend(p)

    metrics = compute_forecast_metrics(np.array(all_y_true), np.array(all_y_pred))

    # Fit final model on all data
    final_model: DemandForecaster
    if model_name == "xgboost":
        final_model = XGBoostDemandForecaster()
    elif model_name == "sarima":
        final_model = SarimaForecaster()
    else:
        final_model = SeasonalNaiveForecaster()

    final_model.fit(series)
    return final_model, metrics
