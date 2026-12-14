from functools import lru_cache
from pathlib import Path
import sys
from typing import List

from pydantic import Field
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


ENV_FILES = (".env",) if "pytest" in sys.modules else (Path(__file__).resolve().parents[3] / ".env", ".env")


class Settings(BaseSettings):
    app_name: str = "tourforge"
    api_prefix: str = "/api"
    environment: str = Field(default="dev", validation_alias="APP_ENV")
    app_secret: str = Field(default="xiangjian-dev-secret-change-me", validation_alias="APP_SECRET")
    database_url: str = Field(default="sqlite:///./xiangjian_dev.db", validation_alias="DATABASE_URL")
    cors_origins: List[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    bootstrap_admin_username: str = Field(default="admin", validation_alias="BOOTSTRAP_ADMIN_USERNAME")
    bootstrap_admin_password: str = Field(default="admin@2026", validation_alias="BOOTSTRAP_ADMIN_PASSWORD")
    bootstrap_admin_name: str = Field(default="系统管理员", validation_alias="BOOTSTRAP_ADMIN_NAME")

    deepseek_api_key: str = Field(default="", validation_alias="DEEPSEEK_API_KEY")
    deepseek_base_url: str = Field(default="https://api.deepseek.com", validation_alias="DEEPSEEK_BASE_URL")
    deepseek_model: str = Field(default="deepseek-chat", validation_alias="DEEPSEEK_MODEL")

    # 讯飞星火 Spark Lite（不思考，用于景点介绍等短文本生成）
    spark_app_id: str = Field(default="", validation_alias="SPARK_APP_ID")
    spark_api_secret: str = Field(default="", validation_alias="SPARK_API_SECRET")
    spark_api_key: str = Field(default="", validation_alias="SPARK_API_KEY")
    spark_base_url: str = Field(default="https://spark-api-open.xf-yun.com/v1", validation_alias="SPARK_BASE_URL")
    spark_model: str = Field(default="lite", validation_alias="SPARK_MODEL")

    dify_base_url: str = Field(default="", validation_alias="DIFY_BASE_URL")
    dify_chatflow_api_key: str = Field(default="", validation_alias="DIFY_CHATFLOW_API_KEY")
    dify_workflow_api_key: str = Field(default="", validation_alias="DIFY_WORKFLOW_API_KEY")
    dify_knowledge_api_key: str = Field(default="", validation_alias="DIFY_KNOWLEDGE_API_KEY")
    dify_title_workflow_api_key: str = Field(default="", validation_alias="DIFY_TITLE_WORKFLOW_API_KEY")
    dify_dataset_api_key: str = Field(default="", validation_alias="DIFY_DATASET_API_KEY")
    dify_knowledge_dataset_id: str = Field(default="", validation_alias="DIFY_KNOWLEDGE_DATASET_ID")

    amap_mcp_url: str = Field(default="https://mcp.amap.com/mcp", validation_alias="AMAP_MCP_URL")
    amap_api_key: str = Field(default="", validation_alias="AMAP_API_KEY")
    js_api_key: str = Field(default="", validation_alias="JS_API_KEY")
    js_api_secret: str = Field(default="", validation_alias="JS_API_SECRET")

    minio_endpoint: str = Field(default="", validation_alias="MINIO_ENDPOINT")
    minio_access_key: str = Field(default="minioadmin", validation_alias="MINIO_ACCESS_KEY")
    minio_secret_key: str = Field(default="minioadmin", validation_alias="MINIO_SECRET_KEY")
    minio_bucket: str = Field(default="xiangjian", validation_alias="MINIO_BUCKET")
    minio_public_url: str = Field(default="", validation_alias="MINIO_PUBLIC_URL")
    storage_local_dir: str = Field(default="", validation_alias="STORAGE_LOCAL_DIR")

    xfyun_app_id: str = Field(default="", validation_alias="XFYUN_APP_ID")
    xfyun_api_key: str = Field(default="", validation_alias="XFYUN_API_KEY")
    xfyun_api_secret: str = Field(default="", validation_alias="XFYUN_API_SECRET")

    model_config = SettingsConfigDict(
        env_file=ENV_FILES,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def normalize_local_database_url(self):
        if self.environment == "dev" and "@mysql:3306" in self.database_url and not Path("/.dockerenv").exists():
            self.database_url = self.database_url.replace("@mysql:3306", "@127.0.0.1:3306")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()

