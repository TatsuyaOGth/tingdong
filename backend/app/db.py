"""SQLite 接続とスキーマ。

派生データの整合は外部キーのカスケード削除で担保する
（recordings → transcription_runs → segments → correction_candidates）。
"""

import sqlite3
from datetime import datetime, timezone

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  original_path TEXT NOT NULL,
  normalized_path TEXT,
  duration_sec REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transcription_runs (
  id TEXT PRIMARY KEY,
  recording_id TEXT NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
  whisper_model TEXT NOT NULL,
  language_hint TEXT,
  params_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_recording ON transcription_runs(recording_id);

CREATE TABLE IF NOT EXISTS segments (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES transcription_runs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  start_time REAL NOT NULL,
  end_time REAL NOT NULL,
  raw_chinese TEXT NOT NULL,
  corrected_chinese TEXT,
  pinyin TEXT,
  japanese TEXT,
  japanese_manual INTEGER NOT NULL DEFAULT 0,
  risk_score INTEGER NOT NULL DEFAULT 0,
  risk_json TEXT,
  metrics_json TEXT,
  learning_status TEXT NOT NULL DEFAULT 'none',
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_segments_run ON segments(run_id, seq);

CREATE TABLE IF NOT EXISTS correction_candidates (
  id TEXT PRIMARY KEY,
  segment_id TEXT NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
  candidate_text TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'suggested',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_candidates_segment ON correction_candidates(segment_id);

CREATE TABLE IF NOT EXISTS pinyin_dictionary (
  id TEXT PRIMARY KEY,
  hanzi TEXT NOT NULL,
  pinyin TEXT NOT NULL,
  context TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  id TEXT PRIMARY KEY,
  whisper_model TEXT NOT NULL,
  language_hint TEXT,
  params_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    # FastAPI は依存関係とエンドポイントを別スレッドで実行しうる。
    # 接続はリクエスト（またはジョブ）ごとに専有するので thread チェックは外す
    conn = sqlite3.connect(config.DB_PATH, timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_db() -> None:
    conn = connect()
    try:
        conn.executescript(SCHEMA)
        # 同じ語の重複登録を防ぐ（どちらが照合に使われるか不明瞭になるため）。
        # 既存DBに重複が残っている場合だけ作成に失敗するので、警告に留める
        try:
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_dictionary_hanzi"
                " ON pinyin_dictionary(hanzi)"
            )
        except sqlite3.IntegrityError:
            print(
                "[db] pinyin_dictionary に重複した hanzi が存在するため"
                " UNIQUEインデックスを作成できませんでした。重複を整理してください。"
            )
        # デフォルト文字起こし設定を1行だけシード（仕様3.6）
        row = conn.execute(
            "SELECT id FROM app_settings WHERE id = 'default'"
        ).fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO app_settings (id, whisper_model, language_hint, params_json, updated_at)"
                " VALUES ('default', ?, ?, ?, ?)",
                (
                    config.DEFAULT_WHISPER_MODEL,
                    config.DEFAULT_LANGUAGE_HINT,
                    config.DEFAULT_PARAMS_JSON,
                    now_iso(),
                ),
            )
        # 前回異常終了で残った queued/running を failed に倒す
        conn.execute(
            "UPDATE transcription_runs SET status = 'failed'"
            " WHERE status IN ('queued', 'running')"
        )
        conn.commit()
    finally:
        conn.close()


def get_db():
    """FastAPI依存関係: リクエストごとに接続を開閉する。"""
    conn = connect()
    try:
        yield conn
    finally:
        conn.close()
