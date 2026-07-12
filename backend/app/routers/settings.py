"""デフォルト文字起こし設定（app_settings、常に1行、仕様3.6・14.6）。"""

import sqlite3

from fastapi import APIRouter, Depends

from ..db import get_db, now_iso
from ..schemas import SettingsIn

router = APIRouter(prefix="/settings", tags=["settings"])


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
        " params_json = ?, updated_at = ? WHERE id = 'default'",
        (
            settings.whisper_model,
            settings.language_hint,
            settings.params_json,
            now_iso(),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM app_settings WHERE id = 'default'").fetchone()
    return dict(row)
