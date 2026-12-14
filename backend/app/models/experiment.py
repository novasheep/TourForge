from sqlalchemy import BigInteger, JSON, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

BIGINT_ID = BigInteger().with_variant(Integer, "sqlite")


class AlgorithmExperiment(Base):
    __tablename__ = "algorithm_experiments"
    __table_args__ = {"comment": "算法研究实验主表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="算法实验ID")
    name: Mapped[str] = mapped_column(String(160), default="", comment="实验名称")
    scenario_key: Mapped[str] = mapped_column(String(80), default="custom", index=True, comment="场景标识")
    dataset_version: Mapped[str] = mapped_column(String(80), default="live_mysql", comment="数据集版本")
    random_seed: Mapped[int] = mapped_column(Integer, default=42, comment="随机种子")
    config_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="实验配置JSON")
    status: Mapped[str] = mapped_column(String(30), default="completed", index=True, comment="实验状态")
    created_by: Mapped[int] = mapped_column(BIGINT_ID, nullable=True, index=True, comment="创建人用户ID")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")

    runs = relationship("AlgorithmRun", back_populates="experiment", cascade="all, delete-orphan")


class AlgorithmRun(Base):
    __tablename__ = "algorithm_runs"
    __table_args__ = {"comment": "算法实验运行记录表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="算法运行ID")
    experiment_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("algorithm_experiments.id"), index=True, comment="实验ID")
    algorithm_key: Mapped[str] = mapped_column(String(80), index=True, comment="算法标识")
    algorithm_name: Mapped[str] = mapped_column(String(120), default="", comment="算法名称")
    algorithm_version: Mapped[str] = mapped_column(String(60), default="p0", comment="算法版本")
    status: Mapped[str] = mapped_column(String(30), default="completed", index=True, comment="运行状态")
    metrics_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="指标JSON")
    constraint_report_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="约束报告JSON")
    route_summary_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="路线汇总JSON")
    trace_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="真实过程日志JSON")
    result_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="结果快照JSON")
    runtime_ms: Mapped[float] = mapped_column(Float, default=0, comment="运行耗时毫秒")
    error_message: Mapped[str] = mapped_column(Text, default="", comment="错误信息")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")

    experiment = relationship("AlgorithmExperiment", back_populates="runs")


class AlgorithmRunItem(Base):
    __tablename__ = "algorithm_run_items"
    __table_args__ = {"comment": "算法实验点位结果表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="算法运行点位ID")
    run_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("algorithm_runs.id"), index=True, comment="运行ID")
    resource_id: Mapped[int] = mapped_column(BIGINT_ID, nullable=True, index=True, comment="关联资源ID")
    day: Mapped[int] = mapped_column(Integer, default=1, comment="第几天")
    order_no: Mapped[int] = mapped_column(Integer, default=1, comment="行程顺序")
    place_name: Mapped[str] = mapped_column(String(160), default="", comment="点位名称")
    longitude: Mapped[float] = mapped_column(Float, default=0, comment="经度")
    latitude: Mapped[float] = mapped_column(Float, default=0, comment="纬度")
    duration_minutes: Mapped[int] = mapped_column(Integer, default=45, comment="停留时长分钟")
    estimated_cost: Mapped[float] = mapped_column(Float, default=0, comment="预计费用")
    score: Mapped[float] = mapped_column(Float, default=0, comment="算法评分")
    reason: Mapped[str] = mapped_column(Text, default="", comment="推荐原因")
    meta_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="扩展信息JSON")
