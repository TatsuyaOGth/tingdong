"""録音: 一覧 / アップロード / 詳細 / 削除 / 音声配信 / 文字起こし開始。"""

import json
import shutil
import sqlite3
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse

from .. import config
from ..db import get_db, now_iso
from ..jobs.queue import Job, job_queue
from ..schemas import TranscribeRequest
from ..services import audio

router = APIRouter(prefix="/recordings", tags=["recordings"])

_MIME = {".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav"}


def _latest_run(conn: sqlite3.Connection, recording_id: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT * FROM transcription_runs WHERE recording_id = ?"
        " ORDER BY created_at DESC, rowid DESC LIMIT 1",
        (recording_id,),
    ).fetchone()


def start_transcription(
    conn: sqlite3.Connection, recording_id: str, req: TranscribeRequest | None = None
) -> dict:
    """既存runを削除して新しいrunを作成しキューへ（仕様3.2: 有効なrunは常に1つ）。

    モデル・言語・パラメータの未指定分は app_settings のデフォルトを使う。
    """
    defaults = conn.execute(
        "SELECT * FROM app_settings WHERE id = 'default'"
    ).fetchone()
    req = req or TranscribeRequest()

    for old in conn.execute(
        "SELECT id, status FROM transcription_runs WHERE recording_id = ?",
        (recording_id,),
    ).fetchall():
        if old["status"] in ("queued", "running"):
            job_queue.cancel_run(old["id"])
    conn.execute(
        "DELETE FROM transcription_runs WHERE recording_id = ?", (recording_id,)
    )

    run = {
        "id": str(uuid.uuid4()),
        "recording_id": recording_id,
        "whisper_model": req.whisper_model or defaults["whisper_model"],
        "language_hint": req.language_hint or defaults["language_hint"],
        "params_json": req.params_json or defaults["params_json"],
        "status": "queued",
        "created_at": now_iso(),
    }
    conn.execute(
        "INSERT INTO transcription_runs"
        " (id, recording_id, whisper_model, language_hint, params_json, status, created_at)"
        " VALUES (:id, :recording_id, :whisper_model, :language_hint, :params_json,"
        "  :status, :created_at)",
        run,
    )
    conn.commit()
    job_queue.enqueue(Job(kind="transcribe", payload={"run_id": run["id"]}, run_id=run["id"]))
    return run


@router.get("")
def list_recordings(conn: sqlite3.Connection = Depends(get_db)):
    """一覧（作成日時の新しい順で固定、仕様14.1）。run状態と要復習件数付き。"""
    rows = conn.execute(
        """
        SELECT r.id, r.title, r.duration_sec, r.created_at,
               t.id AS run_id, t.status AS run_status,
               (SELECT COUNT(*) FROM segments s
                 WHERE s.run_id = t.id AND s.learning_status = 'review') AS review_count
        FROM recordings r
        LEFT JOIN transcription_runs t ON t.id = (
            SELECT id FROM transcription_runs
            WHERE recording_id = r.id ORDER BY created_at DESC, rowid DESC LIMIT 1
        )
        ORDER BY r.created_at DESC, r.rowid DESC
        """
    ).fetchall()
    return [dict(r) for r in rows]


@router.post("", status_code=201)
def upload_recording(
    file: UploadFile, conn: sqlite3.Connection = Depends(get_db)
):
    """アップロード → FFmpeg正規化 → デフォルト設定で文字起こしを自動開始（仕様5.1, 14.2）。

    ファイル保存・FFmpeg・ffprobe はブロッキング処理のため、sync def にして
    FastAPI のスレッドプールで実行する（イベントループを塞がない）。
    """
    filename = file.filename or "recording"
    ext = Path(filename).suffix.lower()
    if ext not in config.ALLOWED_AUDIO_EXTS:
        raise HTTPException(
            400, f"対応していないファイル形式です（.m4a / .mp3 / .wav のみ）: {ext or filename}"
        )

    recording_id = str(uuid.uuid4())
    rec_dir = config.RECORDINGS_DIR / recording_id
    rec_dir.mkdir(parents=True, exist_ok=True)
    original = rec_dir / f"original{ext}"
    normalized = rec_dir / "normalized.wav"
    try:
        with original.open("wb") as out:
            shutil.copyfileobj(file.file, out)
        audio.normalize(original, normalized)
        duration = audio.duration_sec(normalized)
    except audio.AudioError as e:
        shutil.rmtree(rec_dir, ignore_errors=True)
        raise HTTPException(400, f"音声ファイルを処理できませんでした: {e}") from e

    row = {
        "id": recording_id,
        "title": Path(filename).stem,  # 元ファイル名を初期値に（仕様3.1）
        "original_path": str(original),
        "normalized_path": str(normalized),
        "duration_sec": duration,
        "created_at": now_iso(),
    }
    conn.execute(
        "INSERT INTO recordings (id, title, original_path, normalized_path, duration_sec, created_at)"
        " VALUES (:id, :title, :original_path, :normalized_path, :duration_sec, :created_at)",
        row,
    )
    conn.commit()
    run = start_transcription(conn, recording_id)
    return {**row, "run_id": run["id"], "run_status": run["status"]}


@router.get("/{recording_id}")
def get_recording(recording_id: str, conn: sqlite3.Connection = Depends(get_db)):
    """詳細。削除確認ダイアログ・翻訳メニュー用の集計を含む（仕様14.5）。"""
    rec = conn.execute(
        "SELECT * FROM recordings WHERE id = ?", (recording_id,)
    ).fetchone()
    if rec is None:
        raise HTTPException(404, "recording not found")
    run = _latest_run(conn, recording_id)
    counts = {
        "segments_total": 0,
        "review_count": 0,
        "note_count": 0,
        "correction_count": 0,
        "untranslated_count": 0,
    }
    if run is not None:
        counts = conn.execute(
            """
            SELECT COUNT(*) AS segments_total,
                   SUM(CASE WHEN learning_status = 'review' THEN 1 ELSE 0 END) AS review_count,
                   SUM(CASE WHEN note IS NOT NULL AND note != '' THEN 1 ELSE 0 END) AS note_count,
                   (SELECT COUNT(*) FROM correction_candidates c
                     JOIN segments s2 ON s2.id = c.segment_id
                     WHERE s2.run_id = :run_id) AS correction_count,
                   SUM(CASE WHEN japanese IS NULL OR japanese = '' THEN 1 ELSE 0 END)
                     AS untranslated_count
            FROM segments WHERE run_id = :run_id
            """,
            {"run_id": run["id"]},
        ).fetchone()
        counts = {k: counts[k] or 0 for k in counts.keys()}
    return {
        **dict(rec),
        "run": dict(run) if run is not None else None,
        **counts,
    }


@router.delete("/{recording_id}")
def delete_recording(recording_id: str, conn: sqlite3.Connection = Depends(get_db)):
    """録音全体の削除（1系統のみ、仕様第9章）。配下はカスケード削除。"""
    rec = conn.execute(
        "SELECT * FROM recordings WHERE id = ?", (recording_id,)
    ).fetchone()
    if rec is None:
        raise HTTPException(404, "recording not found")
    for run in conn.execute(
        "SELECT id, status FROM transcription_runs WHERE recording_id = ?",
        (recording_id,),
    ).fetchall():
        if run["status"] in ("queued", "running"):
            job_queue.cancel_run(run["id"])
    conn.execute("DELETE FROM recordings WHERE id = ?", (recording_id,))
    conn.commit()
    shutil.rmtree(config.RECORDINGS_DIR / recording_id, ignore_errors=True)
    return {"deleted": recording_id}


@router.get("/{recording_id}/audio")
def get_audio(
    recording_id: str,
    start: float | None = None,  # API互換のため受けるが、シークはクライアント側で行う
    end: float | None = None,
    conn: sqlite3.Connection = Depends(get_db),
):
    """元音声の配信。HTTP Range 対応（FileResponse が処理、仕様第8章）。"""
    rec = conn.execute(
        "SELECT original_path FROM recordings WHERE id = ?", (recording_id,)
    ).fetchone()
    if rec is None:
        raise HTTPException(404, "recording not found")
    path = Path(rec["original_path"])
    if not path.exists():
        raise HTTPException(404, "audio file not found")
    return FileResponse(path, media_type=_MIME.get(path.suffix.lower(), "application/octet-stream"))


@router.post("/{recording_id}/transcribe", status_code=202)
def transcribe(
    recording_id: str,
    req: TranscribeRequest | None = None,
    conn: sqlite3.Connection = Depends(get_db),
):
    """文字起こしの実行/再実行。既存runは削除して作り直す（仕様5.2）。"""
    rec = conn.execute(
        "SELECT id FROM recordings WHERE id = ?", (recording_id,)
    ).fetchone()
    if rec is None:
        raise HTTPException(404, "recording not found")
    run = start_transcription(conn, recording_id, req)
    return run
