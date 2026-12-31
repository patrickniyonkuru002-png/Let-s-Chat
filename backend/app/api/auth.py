import os
import secrets
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models import User, Follow, Post
from app.schemas.user import UserSignup, SignupConfirm, UserLogin, TokenResponse, UserResponse
from app.core.security import hash_password, verify_password, create_access_token, decode_token
from app.core.defaults import DEFAULT_AVATAR
from app.core.email import send_signup_code, send_reset_code, send_delete_code

router = APIRouter(prefix="/api/auth", tags=["auth"])
security = HTTPBearer(auto_error=False)

# In-memory stores. Fine for dev; move to MySQL tables before scaling.
reset_tokens_db = {}
pending_signups_db = {}  # email -> {code, expires, username, hashed_password, full_name, avatar}


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _gen_code() -> str:
    return str(secrets.randbelow(900000) + 100000)


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)) -> User:
    if not credentials:
        raise HTTPException(status_code=401, detail="Not authenticated")
    payload = decode_token(credentials.credentials)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user_id = payload.get("sub")
    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    user.last_seen = datetime.utcnow()
    db.commit()
    return user


def user_to_response(user: User, db: Session) -> UserResponse:
    return UserResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        bio=user.bio,
        avatar=user.avatar,
        is_private=user.is_private,
        show_online_status=getattr(user, "show_online_status", True),
        allow_messages=getattr(user, "allow_messages", True),
        allow_comments=getattr(user, "allow_comments", True),
        allow_tags=getattr(user, "allow_tags", True),
        email_notifications=getattr(user, "email_notifications", True),
        push_notifications=getattr(user, "push_notifications", True),
        followers_count=db.query(Follow).filter(Follow.following_id == user.id).count(),
        following_count=db.query(Follow).filter(Follow.follower_id == user.id).count(),
        posts_count=db.query(Post).filter(Post.author_id == user.id).count(),
    )


# ─────────────────────────────────────────────────────────────────────────────
# Signup (2-step)
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/signup")
def signup(data: UserSignup, db: Session = Depends(get_db)):
    """
    Step 1: validate the email format (Pydantic EmailStr already did that),
    check email/username uniqueness, store a PENDING signup, and email a code.
    The real User row is NOT created until /confirm-signup succeeds.
    """
    email = data.email.strip().lower()
    username = data.username.strip()

    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=400, detail="Username already taken")

    if len(data.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    code = _gen_code()
    pending_signups_db[email] = {
        "code": code,
        "expires": datetime.utcnow() + timedelta(seconds=120),
        "username": username,
        "email": email,
        "hashed_password": hash_password(data.password),
        "full_name": (data.full_name or username).strip(),
        "avatar": data.avatar or DEFAULT_AVATAR,
    }

    try:
        send_signup_code(email, code)
    except Exception as exc:
        pending_signups_db.pop(email, None)
        raise HTTPException(status_code=502, detail="Could not send the verification email. Try again later.") from exc
    if os.getenv("APP_ENV", "development").lower() != "production":
        print(f"\n[SIGNUP CODE for {email}]: {code}\n")

    return {
        "message": "Verification code sent. Check your email and enter it below.",
        "email": email,
    }


@router.post("/resend-signup-code")
def resend_signup_code(data: dict):
    """Resend a fresh code for an in-progress signup."""
    email = (data.get("email") or "").strip().lower()
    if not email or email not in pending_signups_db:
        raise HTTPException(status_code=400, detail="No pending signup for this email. Start over.")

    code = _gen_code()
    pending_signups_db[email]["code"] = code
    pending_signups_db[email]["expires"] = datetime.utcnow() + timedelta(seconds=120)

    try:
        send_signup_code(email, code)
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not send the verification email. Try again later.") from exc
    if os.getenv("APP_ENV", "development").lower() != "production":
        print(f"\n[RESENT SIGNUP CODE for {email}]: {code}\n")

    return {"message": "A fresh verification code has been sent."}


@router.post("/confirm-signup", response_model=TokenResponse)
def confirm_signup(data: SignupConfirm, db: Session = Depends(get_db)):
    """Step 2: verify the code, then actually create the User row and return a JWT."""
    email = data.email.strip().lower()
    entry = pending_signups_db.get(email)

    if not entry:
        raise HTTPException(status_code=400, detail="No pending signup for this email. Start over.")
    if datetime.utcnow() > entry["expires"]:
        del pending_signups_db[email]
        raise HTTPException(status_code=400, detail="Code expired. Please request a new one.")
    if entry["code"] != str(data.code).strip():
        raise HTTPException(status_code=400, detail="Incorrect verification code.")

    # Re-check uniqueness in case someone grabbed it in the meantime
    if db.query(User).filter(User.email == email).first():
        del pending_signups_db[email]
        raise HTTPException(status_code=400, detail="Email already registered")
    if db.query(User).filter(User.username == entry["username"]).first():
        raise HTTPException(status_code=400, detail="Username already taken")

    user = User(
        username=entry["username"],
        email=entry["email"],
        full_name=entry["full_name"],
        hashed_password=entry["hashed_password"],
        avatar=entry["avatar"],
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    del pending_signups_db[email]

    return TokenResponse(
        access_token=create_access_token({"sub": str(user.id)}),
        user=user_to_response(user, db),
    )


# ─────────────────────────────────────────────────────────────────────────────
# Login
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/login", response_model=TokenResponse)
def login(data: UserLogin, db: Session = Depends(get_db)):
    email = data.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return TokenResponse(
        access_token=create_access_token({"sub": str(user.id)}),
        user=user_to_response(user, db),
    )


# ─────────────────────────────────────────────────────────────────────────────
# Password reset
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/forgot-password")
def forgot_password(data: dict, db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    user = db.query(User).filter(User.email == email).first()
    if not user:
        return {"message": "If that email exists, a reset code has been sent"}

    code = _gen_code()
    reset_tokens_db[email] = {
        "code": code,
        "expires": datetime.utcnow() + timedelta(seconds=120),
        "user_id": user.id,
    }

    send_reset_code(email, code)
    print(f"\n[RESET CODE for {email}]: {code}\n")

    return {"message": "If that email exists, a reset code has been sent"}


@router.post("/reset-password")
def reset_password(data: dict, db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    code = data.get("code")
    new_password = data.get("newPassword")

    if not email or not code or not new_password:
        raise HTTPException(status_code=400, detail="Email, code, and new password are required")

    entry = reset_tokens_db.get(email)
    if not entry or datetime.utcnow() > entry["expires"] or entry["code"] != str(code):
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    user = db.query(User).filter(User.id == entry["user_id"]).first()
    if not user:
        raise HTTPException(status_code=400, detail="User not found")

    user.hashed_password = hash_password(new_password)
    db.commit()
    del reset_tokens_db[email]
    return {"message": "Password reset successful"}


# ─────────────────────────────────────────────────────────────────────────────
# Logout & account deletion
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    return {"message": "Logged out successfully"}


@router.post("/account/request-delete")
def request_delete_account(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    code = _gen_code()
    current_user.delete_code = code
    current_user.delete_code_expires = datetime.utcnow() + timedelta(seconds=120)
    db.commit()

    send_delete_code(current_user.email, code)
    print(f"\n[DELETE CODE for {current_user.email}]: {code}\n")

    return {"message": "Verification code sent"}


@router.post("/account/confirm-delete")
def confirm_delete_account(data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not current_user.delete_code or current_user.delete_code != data.get("code"):
        raise HTTPException(status_code=400, detail="Invalid code")
    db.delete(current_user)
    db.commit()
    return {"message": "Account deleted"}
