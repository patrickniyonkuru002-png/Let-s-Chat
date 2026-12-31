import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = "sqlite:///./letschat.db"

SECRET_KEY = os.getenv("SECRET_KEY", "lets-chat-super-secret-key-change-me")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# NEW — YouTube Data API v3 key (server-side)
YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY", "AIzaSyCFRp0TIqx2ypiIos0zU5SneYa20TIT2GI")
# ── Web Push (VAPID) ─────────────────────────────
VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "BNtEvzpV2Uq9xXWBiY7iVxtqCWZRRwXq2x3QtqOGrZWmQMyit4cU3heUt1FSkk3rZb_bi-4lJPIb71_-gkdTIW8")
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "Ooj8JZZ-fto6_xnHNfxN6xxE5Sm0rQWGiOGnesy4JqQ")
VAPID_CLAIMS_EMAIL = os.getenv("VAPID_CLAIMS_EMAIL", "mailto:letschatapp6@gmail.com")