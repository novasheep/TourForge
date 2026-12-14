from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import admin, agent, algorithm_lab, auth, community, culture, favorites, health, inquiries, integrations, itineraries, map as map_api, merchant_ops, merchants, preferences, profile, uploads, villages, voice, vr, workflows
from app.api import knowledge, place_intro, guide_references
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.models import workflow as _workflow_models  # noqa: F401
from app.services.secret_config_service import refresh_runtime_cache
from app.services.seed_service import ensure_seed_data
from app.services.storage_service import local_upload_dir
from app.services.workflow_engine import ensure_default_workflows


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="TourForge (智游工坊) API", version="2.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(knowledge.router, prefix=settings.api_prefix)
    app.include_router(guide_references.router, prefix=settings.api_prefix)
    app.include_router(place_intro.router, prefix=settings.api_prefix)
    app.include_router(health.router, prefix=settings.api_prefix)
    app.include_router(auth.router, prefix=settings.api_prefix)
    app.include_router(agent.router, prefix=settings.api_prefix)
    app.include_router(community.router, prefix=settings.api_prefix)
    app.include_router(culture.router, prefix=settings.api_prefix)
    app.include_router(favorites.router, prefix=settings.api_prefix)
    app.include_router(integrations.router, prefix=settings.api_prefix)
    app.include_router(itineraries.router, prefix=settings.api_prefix)
    app.include_router(map_api.router, prefix=settings.api_prefix)
    app.include_router(uploads.router, prefix=settings.api_prefix)
    app.include_router(inquiries.router, prefix=settings.api_prefix)
    app.include_router(merchant_ops.router, prefix=settings.api_prefix)
    app.include_router(merchants.router, prefix=settings.api_prefix)
    app.include_router(admin.router, prefix=settings.api_prefix)
    app.include_router(workflows.router, prefix=settings.api_prefix)
    app.include_router(algorithm_lab.router, prefix=settings.api_prefix)
    app.include_router(profile.router, prefix=settings.api_prefix)
    app.include_router(preferences.router, prefix=settings.api_prefix)
    app.include_router(villages.router, prefix=settings.api_prefix)
    app.include_router(vr.router, prefix=settings.api_prefix)
    app.include_router(voice.router, prefix=settings.api_prefix)

    # 本地上传目录（对象存储不可用时的回退），可通过 STORAGE_LOCAL_DIR 配置
    upload_dir = local_upload_dir()
    upload_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(upload_dir)), name="uploads")

    @app.on_event("startup")
    def startup():
        Base.metadata.create_all(bind=engine)
        db = SessionLocal()
        try:
            ensure_seed_data(db)
            refresh_runtime_cache(db)
            ensure_default_workflows(db)
        finally:
            db.close()

    return app


app = create_app()


