from typing import Optional
from pydantic import BaseModel, EmailStr


class UserSignup(BaseModel):
    username: str
    email: EmailStr
    password: str
    full_name: Optional[str] = None
    avatar: Optional[str] = None


class SignupConfirm(BaseModel):
    email: EmailStr
    code: str


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    bio: Optional[str] = None
    avatar: Optional[str] = None
    is_private: Optional[bool] = None
    show_online_status: Optional[bool] = None
    allow_messages: Optional[bool] = None
    allow_comments: Optional[bool] = None
    allow_tags: Optional[bool] = None
    email_notifications: Optional[bool] = None
    push_notifications: Optional[bool] = None


class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    full_name: Optional[str] = None
    bio: Optional[str] = None
    avatar: Optional[str] = None
    is_private: bool = False
    show_online_status: bool = True
    allow_messages: bool = True
    allow_comments: bool = True
    allow_tags: bool = True
    email_notifications: bool = True
    push_notifications: bool = True
    followers_count: int = 0
    following_count: int = 0
    posts_count: int = 0

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse