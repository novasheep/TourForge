from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.common import CultureAskRequest
from app.services.rag_service import RagService

router = APIRouter(prefix="/culture", tags=["culture"])


@router.post("/ask")
def ask_culture(request: CultureAskRequest, db: Session = Depends(get_db)):
    return RagService(db).answer(request.question, village_id=request.village_id or 1)

