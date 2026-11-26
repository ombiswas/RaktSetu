"""Security dependencies for internal microservice authentication."""

import secrets

from fastapi import Header, HTTPException, status

from app.config import settings


async def verify_internal_api_key(
    x_internal_key: str | None = Header(default=None, alias="X-Internal-Key"),
) -> str:
    """Validate X-Internal-Key header against configured internal secret."""
    if not x_internal_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-Internal-Key header",
        )

    # Constant-time comparison to prevent timing side-channel attacks
    is_valid = secrets.compare_digest(x_internal_key, settings.internal_api_key)
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid X-Internal-Key header",
        )

    return x_internal_key
