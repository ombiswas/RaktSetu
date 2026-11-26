---
title: RaktSetu ML Service
emoji: 🩸
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# RaktSetu ML Service

Emergency Blood Donor Response Probability Prediction Microservice.

## Overview

RaktSetu ML Service provides calibrated probability scores representing the likelihood of a voluntary blood donor responding positively to an emergency blood dispatch notification.

### Pre-Notification Features Only (Strict Zero Data Leakage)
Every inference and training feature is known **prior** to sending the notification:
- `distance_km`: Haversine or routing road distance to transfusion facility
- `travel_minutes`: Routing travel duration (nullable if routing provider times out)
- `days_since_last_donation`: Elapsed days since preceding blood donation
- `donations_last_12m`: Confirmed donations in the trailing 12 months
- `past_response_rate`: Historical response acceptance proportion
- `past_notifications_7d`: Notification dispatch frequency in trailing 7 days (fatigue tracking)
- `hour_of_day`: Dispatch hour (0-23)
- `day_of_week`: Dispatch day of week (0=Mon, ..., 6=Sun)
- `urgency`: Request urgency tier (`critical`, `urgent`, `standard`)
- `units_needed`: Blood units requested
- `blood_group_rarity`: Frequency of donor blood type in general population

## API Endpoints

- `GET /health`: Service health and model status
- `GET /v1/models`: List active models and calibration metrics (requires `X-Internal-Key`)
- `POST /v1/predict/response`: Batch candidate scoring (requires `X-Internal-Key`)

## Running Locally

```bash
# Setup virtual environment
uv venv --python 3.11 .venv
uv pip install -r requirements.txt

# Generate synthetic dataset and train model
uv run python training/generate_data.py --seed 42
uv run python training/train_response.py --seed 42

# Run test suite
uv run pytest -v

# Run lint checks
uv run ruff check .

# Start development server
uv run uvicorn app.main:app --host 0.0.0.0 --port 7860
```

## Docker & Hugging Face Spaces

The Dockerfile is configured for non-root execution (`appuser` with UID 1000) on port 7860.
