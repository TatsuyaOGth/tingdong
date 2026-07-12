"""FastAPI アプリサーバー（仕様第2章）。

同一LAN・自分専用前提のため認証レイヤは持たない（仕様第9章）。
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .db import init_db
from .jobs.queue import job_queue
from .routers import dictionary, recordings, runs, segments, settings


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    job_queue.start()
    yield


app = FastAPI(title="tingdong", lifespan=lifespan)

# 同一LAN内の別ポート/別ホストからのアクセスを許容（認証なし前提）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(recordings.router)
app.include_router(runs.router)
app.include_router(segments.router)
app.include_router(dictionary.router)
app.include_router(settings.router)


@app.get("/")
def health():
    return {"ok": True}
