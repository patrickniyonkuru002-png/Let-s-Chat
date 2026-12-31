from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models import User
from app.api.auth import get_current_user
from app.core.email import send_support_email

router = APIRouter(prefix="/api/support", tags=["support"])


@router.post("/message")
def send_support_message(data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    problem = (data.get("problem") or "").strip()
    if not problem:
        raise HTTPException(status_code=400, detail="Please describe your problem")
    if len(problem) > 5000:
        raise HTTPException(status_code=400, detail="Message too long (max 5000 chars)")

    name = current_user.full_name or current_user.username
    send_support_email(current_user.email, name, problem)
    print(f"\n[SUPPORT] From {current_user.email}: {problem}\n")

    return {"message": "Your message has been sent. We'll reach out to your email."}