"""デフォルト設定（app_settings、常に1行、仕様3.6・14.6）。

文字起こし（Whisper）に加え、翻訳・補正（Ollama）のモデル・思考モードも
同じ行で管理する。
"""

import sqlite3

import httpx
from fastapi import APIRouter, Depends

from .. import config
from ..db import get_db, now_iso
from ..schemas import SettingsIn

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("/ollama-models")
def list_ollama_models():
    """インストール済みOllamaモデル名の一覧（設定画面の入力候補用）。

    Ollamaが起動していなければ空リストを返す（エラーにしない）。
    """
    try:
        resp = httpx.get(f"{config.OLLAMA_BASE_URL}/api/tags", timeout=3)
        resp.raise_for_status()
        return [m["name"] for m in resp.json().get("models", [])]
    except (httpx.HTTPError, ValueError, KeyError):
        return []


@router.get("")
def get_settings(conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT * FROM app_settings WHERE id = 'default'").fetchone()
    return dict(row)


@router.put("")
def update_settings(
    settings: SettingsIn, conn: sqlite3.Connection = Depends(get_db)
):
    conn.execute(
        "UPDATE app_settings SET whisper_model = ?, language_hint = ?,"
        " params_json = ?, ollama_model = ?, ollama_think = ?, updated_at = ?"
        " WHERE id = 'default'",
        (
            settings.whisper_model,
            settings.language_hint,
            settings.params_json,
            settings.ollama_model or config.OLLAMA_MODEL,
            1 if settings.ollama_think else 0,
            now_iso(),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM app_settings WHERE id = 'default'").fetchone()
    return dict(row)
