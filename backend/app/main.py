from __future__ import annotations

import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .core.config import settings
from .db.base import Base
from .db.session import engine
from .logging_config import configure_logging
from .modules.agreements.router import progress_router, router as agreements_router
from .modules.partners.router import router as partners_router
from .modules.users.router import auth_router, router as users_router
from .modules.workflows.router import dashboard_router, notifications_router, reports_router
from .modules.templates.router import router as templates_router
from .modules.configuration.router import router as configuration_router
from .seed import seed
from .modules.agreements.expiry import run_daily_expiry_check

configure_logging()
logger = logging.getLogger("accord360.api")

settings.validate()
if settings.environment == "test":
    Base.metadata.create_all(bind=engine)
if settings.seed_demo_data:
    seed(reset=False, demo=True)
else:
    # Form field definitions are configuration, not demo data: a clean database
    # needs them before any agreement can be created. Idempotent.
    try:
        from .db.session import SessionLocal
        from .seed import disable_legacy_demo_users, seed_field_definitions, seed_partner_reference_data, seed_schools

        with SessionLocal() as _db:
            seed_field_definitions(_db)
            seed_partner_reference_data(_db)
            seed_schools(_db)
            retired = disable_legacy_demo_users(_db)
            _db.commit()
            if retired:
                logger.info("legacy_demo_users_disabled count=%s", retired)
    except Exception:  # tables not migrated yet; `alembic upgrade head` first
        logger.warning("field_definitions_not_seeded", exc_info=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    from apscheduler.schedulers.background import BackgroundScheduler

    if settings.storage_enabled:
        from .utils.storage import StorageError, ensure_bucket

        for attempt in range(1, 11):  # storage may still be starting alongside us
            try:
                ensure_bucket()
                logger.info("object_storage_ready bucket=%s", settings.storage_bucket)
                break
            except StorageError:
                logger.warning("object_storage_not_ready attempt=%s", attempt, exc_info=attempt == 10)
                time.sleep(3)
    scheduler = BackgroundScheduler(timezone="UTC")
    # Checked hourly and once at start-up; the check records the day it ran,
    # so expiry notices and progress reminders still go out once a day even
    # when the app restarts often.
    from datetime import datetime as _datetime, timezone as _timezone
    scheduler.add_job(
        run_daily_expiry_check, "interval", hours=1, id="daily-expiry-check", replace_existing=True,
        max_instances=1, coalesce=True,
        **({"next_run_time": _datetime.now(_timezone.utc)} if settings.environment != "test" else {}),
    )
    if settings.google_drive_enabled and settings.environment != "test" and settings.drive_access_sweep_minutes > 0:
        from .modules.agreements.drive_sweep import run_drive_access_sweep

        scheduler.add_job(
            run_drive_access_sweep, "interval", minutes=settings.drive_access_sweep_minutes,
            id="drive-access-sweep", replace_existing=True, max_instances=1, coalesce=True,
        )
        logger.info("drive_access_sweep_started every=%sm", settings.drive_access_sweep_minutes)
    if settings.google_drive_enabled and settings.environment != "test":
        from .modules.agreements.drive_setup import retry_due

        # Starts Doc setups interrupted by a restart and retries failed ones.
        scheduler.add_job(
            retry_due, "interval", seconds=30, id="drive-setup-retry", replace_existing=True,
            max_instances=1, coalesce=True, next_run_time=_datetime.now(_timezone.utc),
        )
    scheduler.start()
    logger.info("daily_expiry_scheduler_started job_id=daily-expiry-check")
    try:
        yield
    finally:
        scheduler.shutdown(wait=False)
        logger.info("daily_expiry_scheduler_stopped")

app = FastAPI(
    title="Accord 360 API",
    description="MoU / CRA / CA lifecycle, workflow, M&E and partnership performance platform.",
    version="1.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_logging_middleware(request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    started = time.perf_counter()
    response = None
    try:
        response = await call_next(request)
        return response
    except Exception:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        logger.exception(
            "request_failed request_id=%s method=%s path=%s duration_ms=%s",
            request_id,
            request.method,
            request.url.path,
            duration_ms,
        )
        raise
    finally:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        status_code = response.status_code if response is not None else 500
        logger.info(
            "request request_id=%s method=%s path=%s status=%s duration_ms=%s",
            request_id,
            request.method,
            request.url.path,
            status_code,
            duration_ms,
        )
        if response is not None:
            response.headers["X-Request-ID"] = request_id

for router in [auth_router, users_router, partners_router, agreements_router, progress_router, templates_router, configuration_router, dashboard_router, notifications_router, reports_router]:
    app.include_router(router, prefix="/api")

logger.info(
    "application_ready environment=%s database=%s object_storage=%s log_level=%s",
    settings.environment,
    "postgresql" if settings.database_url.startswith(("postgres://", "postgresql://", "postgresql+")) else "sqlite",
    settings.storage_enabled,
    settings.log_level,
)


@app.get("/")
def root():
    return {"name": settings.app_name, "status": "running", "docs": "/docs", "version": "1.2.0"}


@app.get("/health")
def health():
    """Report application and database readiness for Compose/load balancers."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception:
        logger.exception("database_healthcheck_failed")
        return JSONResponse(
            status_code=503,
            content={"status": "unhealthy", "environment": settings.environment, "database": "unavailable"},
        )

    return {"status": "healthy", "environment": settings.environment, "database": "connected"}
