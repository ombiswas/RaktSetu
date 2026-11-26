# Build and run stage for RaktSetu ML Service
# Compatible with Hugging Face Spaces (runs as non-root on port 7860)

FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=7860 \
    HOST=0.0.0.0

# Create non-root user (UID 1000 is standard for Hugging Face Spaces)
RUN useradd -m -u 1000 appuser

WORKDIR /app

# Install system dependencies if needed
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Copy application files, training code, and pre-trained artifacts
COPY --chown=appuser:appuser app/ ./app/
COPY --chown=appuser:appuser training/ ./training/
COPY --chown=appuser:appuser artifacts/ ./artifacts/
COPY --chown=appuser:appuser pyproject.toml README.md ./

# Set ownership and switch to non-root user
USER appuser

# Expose target port for Hugging Face Spaces
EXPOSE 7860

# Healthcheck for container orchestration
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:7860/health || exit 1

# Launch FastAPI app with Uvicorn
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
