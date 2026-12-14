from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import Merchant
from app.schemas.common import MerchantOut

router = APIRouter(prefix="/merchants", tags=["merchants"])


@router.get("", response_model=List[MerchantOut])
def list_merchants(village_id: int = 1, db: Session = Depends(get_db)):
    return db.query(Merchant).filter(Merchant.village_id == village_id).order_by(Merchant.id.asc()).all()

