from fastapi import APIRouter

from app.schemas.common import DifyStatusOut
from app.services.dify_service import DifyService

router = APIRouter(prefix="/integrations", tags=["integrations"])


@router.get("/dify/status", response_model=DifyStatusOut)
def dify_status():
    return DifyService().status()
