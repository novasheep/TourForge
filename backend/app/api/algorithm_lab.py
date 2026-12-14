from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.core.auth import require_permissions
from app.core.database import get_db
from app.services.algorithm_lab.experiment_service import AlgorithmExperimentService

router = APIRouter(prefix="/admin/algorithm-lab", tags=["algorithm-lab"])


@router.get("/scenarios", dependencies=[Depends(require_permissions("algorithm:experiment:manage"))])
def list_scenarios(db: Session = Depends(get_db)):
    return AlgorithmExperimentService(db).scenarios()


@router.get("/metrics", dependencies=[Depends(require_permissions("algorithm:experiment:manage"))])
def metric_definitions(db: Session = Depends(get_db)):
    return AlgorithmExperimentService(db).metric_definitions()


@router.get("/data-quality", dependencies=[Depends(require_permissions("algorithm:experiment:manage"))])
def data_quality(village_id: int = 1, db: Session = Depends(get_db)):
    return AlgorithmExperimentService(db).data_quality(village_id)


@router.get("/live-pois", dependencies=[Depends(require_permissions("algorithm:experiment:manage"))])
async def search_live_pois(keyword: str, city: str = "", limit: int = 8):
    if len(keyword.strip()) > 80 or len(city.strip()) > 60:
        raise HTTPException(status_code=422, detail="关键词或城市名称过长")
    from app.services.amap_service import AmapService

    return await AmapService().search_places_live(keyword, city=city, limit=max(1, min(limit, 10)))


@router.post("/data-quality/repair-coordinates")
async def repair_coordinates(
    payload: dict,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    return await AlgorithmExperimentService(db).repair_coordinates(
        village_id=int(payload.get("village_id") or 1),
        limit=int(payload.get("limit") or 20),
        dry_run=bool(payload.get("dry_run", True)),
    )


@router.post("/data-quality/structure-open-times")
def structure_open_times(
    payload: dict,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    return AlgorithmExperimentService(db).structure_open_times(
        village_id=int(payload.get("village_id") or 1),
        limit=int(payload.get("limit") or 100),
        dry_run=bool(payload.get("dry_run", True)),
    )


@router.post("/experiments")
async def create_experiment(
    payload: dict,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    experiment = await AlgorithmExperimentService(db).run(payload, actor)
    return AlgorithmExperimentService(db).to_response(experiment)


@router.get("/experiments", dependencies=[Depends(require_permissions("algorithm:experiment:manage"))])
def list_experiments(
    limit: int = 20,
    scenario_key: str = "",
    status: str = "",
    db: Session = Depends(get_db),
):
    return AlgorithmExperimentService(db).list_experiments(limit=limit, scenario_key=scenario_key, status=status)


@router.get("/experiments/{experiment_id}")
def get_experiment(
    experiment_id: int,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    service = AlgorithmExperimentService(db)
    try:
        return service.to_response(service.get(experiment_id))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/experiments/{experiment_id}/export")
def export_experiment(
    experiment_id: int,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    service = AlgorithmExperimentService(db)
    try:
        return service.export(experiment_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/experiments/{experiment_id}/export.csv")
def export_experiment_csv(
    experiment_id: int,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    service = AlgorithmExperimentService(db)
    try:
        content = service.export_csv(experiment_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    headers = {"Content-Disposition": f'attachment; filename="algorithm-experiment-{experiment_id}.csv"'}
    return Response(content=content, media_type="text/csv; charset=utf-8", headers=headers)


@router.post("/experiments/{experiment_id}/conclusion")
async def experiment_conclusion(
    experiment_id: int,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    """用大模型根据实验指标生成学术风格的结论解读。"""
    from app.services.llm_service import LlmService

    service = AlgorithmExperimentService(db)
    try:
        context = service.conclusion_context(experiment_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    conclusion = await LlmService().generate_experiment_conclusion(context)
    if not conclusion:
        raise HTTPException(status_code=502, detail="结论生成失败，请稍后重试")
    experiment = service.get(experiment_id)
    experiment.config_json = {**(experiment.config_json or {}), "conclusion": conclusion}
    db.commit()
    return {"experiment_id": experiment_id, "conclusion": conclusion}


@router.post("/replan-scenarios")
async def create_replan_scenario(
    payload: dict,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    experiment = await AlgorithmExperimentService(db).run_replan_scenario(payload, actor)
    return AlgorithmExperimentService(db).to_response(experiment)


@router.post("/ablation-scenarios")
async def create_ablation_scenario(
    payload: dict,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("algorithm:experiment:manage")),
):
    experiment = await AlgorithmExperimentService(db).run_ablation_scenario(payload, actor)
    return AlgorithmExperimentService(db).to_response(experiment)
