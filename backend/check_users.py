from app.db.database import SessionLocal
from app.models import User

db = SessionLocal()
users = db.query(User).all()

print("Total users:", len(users))
for u in users:
    hp = u.hashed_password or "NONE"
    print(f"  id={u.id}  username={u.username}  email={u.email}")
    print(f"    hash preview: {hp[:40]}")

db.close()