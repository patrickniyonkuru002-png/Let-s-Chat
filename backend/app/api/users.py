from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models import User, Follow
from app.schemas.user import UserUpdate, UserResponse
from app.api.auth import get_current_user, user_to_response

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/profile", response_model=UserResponse)
def get_profile(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return user_to_response(current_user, db)


@router.put("/profile", response_model=UserResponse)
def update_profile(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for field in [
        "full_name", "bio", "avatar", "is_private",
        "show_online_status", "allow_messages", "allow_comments", "allow_tags",
        "email_notifications", "push_notifications",
    ]:
        val = getattr(data, field, None)
        if val is not None:
            setattr(current_user, field, val)
    db.commit()
    db.refresh(current_user)
    return user_to_response(current_user, db)


@router.get("/search")
def search_users(
    q: str = Query(""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not q:
        return {"users": []}
    users = (
        db.query(User)
        .filter((User.username.ilike(f"%{q}%")) | (User.full_name.ilike(f"%{q}%")))
        .limit(20)
        .all()
    )
    return {"users": [user_to_response(u, db) for u in users]}


@router.get("/directory")
def list_user_directory(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List registered accounts with only the fields needed by the people directory."""
    users = db.query(User).order_by(User.username.asc()).all()
    return {
        "count": len(users),
        "users": [
            {
                "id": user.id,
                "username": user.username,
                "full_name": user.full_name,
                "avatar": user.avatar,
            }
            for user in users
        ],
    }


@router.get("/followers")
def get_followers(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    follows = db.query(Follow).filter(Follow.following_id == current_user.id).all()
    users = [db.query(User).filter(User.id == f.follower_id).first() for f in follows]
    users = [u for u in users if u]
    return {"followers": [user_to_response(u, db) for u in users], "count": len(users)}


@router.get("/following")
def get_following(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    follows = db.query(Follow).filter(Follow.follower_id == current_user.id).all()
    users = [db.query(User).filter(User.id == f.following_id).first() for f in follows]
    users = [u for u in users if u]
    return {"following": [user_to_response(u, db) for u in users], "count": len(users)}


@router.post("/follow/{user_id}")
def follow_user(user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot follow yourself")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    existing = db.query(Follow).filter(
        Follow.follower_id == current_user.id, Follow.following_id == user_id
    ).first()
    if existing:
        return {"message": "Already following"}
    db.add(Follow(follower_id=current_user.id, following_id=user_id))
    db.commit()
    return {"message": "Followed successfully"}


@router.delete("/follow/{user_id}")
def unfollow_user(user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    follow = db.query(Follow).filter(
        Follow.follower_id == current_user.id, Follow.following_id == user_id
    ).first()
    if follow:
        db.delete(follow)
        db.commit()
    return {"message": "Unfollowed successfully"}


@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user_to_response(user, db)
