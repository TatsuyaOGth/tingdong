"""init_db の後付けマイグレーション（app_settings への Ollama 設定カラム追加）。"""

import sqlite3

from app import config, db


def test_init_db_adds_ollama_columns_to_existing_settings(tmp_path, monkeypatch):
    old_db = tmp_path / "old.db"
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "DB_PATH", old_db)

    # 旧スキーマ（ollama_model / ollama_think なし）のDBを作る
    conn = sqlite3.connect(old_db)
    conn.execute(
        """
        CREATE TABLE app_settings (
          id TEXT PRIMARY KEY,
          whisper_model TEXT NOT NULL,
          language_hint TEXT,
          params_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        "INSERT INTO app_settings VALUES ('default', 'old-model', 'zh', '{}', 't')"
    )
    conn.commit()
    conn.close()

    db.init_db()

    conn = sqlite3.connect(old_db)
    conn.row_factory = sqlite3.Row
    row = conn.execute(
        "SELECT * FROM app_settings WHERE id = 'default'"
    ).fetchone()
    conn.close()
    # 既存の値は保持しつつ、新カラムが初期値で埋まる
    assert row["whisper_model"] == "old-model"
    assert row["ollama_model"] == config.OLLAMA_MODEL
    assert row["ollama_think"] == 0
