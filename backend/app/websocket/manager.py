from typing import Dict
from fastapi import WebSocket

class ConnectionManager:
    def __init__(self):
        self.active: Dict[int, WebSocket] = {}

    async def connect(self, user_id: int, websocket: WebSocket):
        await websocket.accept()
        self.active[user_id] = websocket

    def disconnect(self, user_id: int):
        self.active.pop(user_id, None)

    async def send_to_user(self, user_id: int, payload: dict):
        ws = self.active.get(int(user_id))
        if ws:
            try: await ws.send_json(payload)
            except Exception: self.disconnect(user_id)

    async def broadcast(self, payload: dict):
        for ws in list(self.active.values()):
            try: await ws.send_json(payload)
            except Exception: pass

manager = ConnectionManager()