import sqlite3

c = sqlite3.connect("letschat.db")
cur = c.cursor()
try:
    cur.execute("""
        CREATE TABLE IF NOT EXISTS note_likes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            note_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            created_at DATETIME,
            UNIQUE(note_id, user_id)
        )
    """)
    print("OK: note_likes table")
except sqlite3.OperationalError as e:
    print("note_likes:", e)

c.commit()
c.close()
print("✅ done")