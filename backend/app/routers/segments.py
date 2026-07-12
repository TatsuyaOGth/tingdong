"""区間: 手動更新 / 補正候補の生成・採用・却下。"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from ..db import get_db
from ..jobs.queue import Job, job_queue
from ..providers.pinyin_pypinyin import PypinyinGenerator
from ..schemas import CorrectionDecision, SegmentPatch

router = APIRouter(prefix="/segments", tags=["segments"])

CORRECTION_TIMEOUT_SEC = 300


def _get_segment(conn: sqlite3.Connection, segment_id: str) -> sqlite3.Row:
    seg = conn.execute(
        "SELECT * FROM segments WHERE id = ?", (segment_id,)
    ).fetchone()
    if seg is None:
        raise HTTPException(404, "segment not found")
    return seg


def _pinyin_gen(conn: sqlite3.Connection) -> PypinyinGenerator:
    entries = [
        (r["hanzi"], r["pinyin"])
        for r in conn.execute("SELECT hanzi, pinyin FROM pinyin_dictionary").fetchall()
    ]
    return PypinyinGenerator(entries)


@router.patch("/{segment_id}")
def patch_segment(
    segment_id: str,
    patch: SegmentPatch,
    conn: sqlite3.Connection = Depends(get_db),
):
    """原文/ピンイン/翻訳/学習状態/メモの手動更新（仕様6章・14.4）。

    - raw_chinese は上書き禁止。原文修正は corrected_chinese に入る（仕様3.3）
    - 原文修正時はピンインを自動再生成（同時に pinyin 指定があれば指定値優先）
    - japanese の手動変更は japanese_manual=1（一括翻訳の自動上書き抑止）
    """
    seg = _get_segment(conn, segment_id)
    data = patch.model_dump(exclude_unset=True)
    updates: dict = {}

    if "corrected_chinese" in data:
        new_text = data["corrected_chinese"]
        # 空文字/None は「補正の取り消し」として扱い raw に戻す
        updates["corrected_chinese"] = new_text if new_text else None
        if data.get("pinyin") is None:
            current = updates["corrected_chinese"] or seg["raw_chinese"]
            updates["pinyin"] = _pinyin_gen(conn).to_pinyin(current)
    if data.get("pinyin") is not None:
        updates["pinyin"] = data["pinyin"]
    if "japanese" in data:
        updates["japanese"] = data["japanese"]
        updates["japanese_manual"] = 1
    if "learning_status" in data and data["learning_status"] is not None:
        updates["learning_status"] = data["learning_status"]
    if "note" in data:
        updates["note"] = data["note"]

    if updates:
        sets = ", ".join(f"{k} = :{k}" for k in updates)
        conn.execute(
            f"UPDATE segments SET {sets} WHERE id = :segment_id",
            {**updates, "segment_id": segment_id},
        )
        conn.commit()
    return dict(_get_segment(conn, segment_id))


@router.post("/{segment_id}/correction", status_code=201)
def generate_correction(
    segment_id: str, conn: sqlite3.Connection = Depends(get_db)
):
    """補正候補の生成（Ollama、編集モードから個別実行、仕様5.6・14.4）。

    Whisper実行中はキューが塞がっているため 409 を返す（逐次実行の排他）。
    """
    seg = _get_segment(conn, segment_id)
    if job_queue.transcribe_busy():
        raise HTTPException(
            409, "文字起こしを実行中です。完了後にもう一度お試しください。"
        )
    job = job_queue.enqueue(
        Job(kind="correct", payload={"segment_id": segment_id}, run_id=seg["run_id"])
    )
    if not job.done.wait(CORRECTION_TIMEOUT_SEC):
        raise HTTPException(504, "補正候補の生成がタイムアウトしました。")
    if job.error or job.result is None:
        raise HTTPException(502, "補正候補の生成に失敗しました。Ollamaの起動を確認してください。")
    return job.result


@router.post("/{segment_id}/correction/accept")
def accept_correction(
    segment_id: str,
    decision: CorrectionDecision,
    conn: sqlite3.Connection = Depends(get_db),
):
    """補正候補の採用 → corrected_chinese に反映し、ピンイン再生成（仕様5.6）。"""
    seg = _get_segment(conn, segment_id)
    cand = conn.execute(
        "SELECT * FROM correction_candidates WHERE id = ? AND segment_id = ?",
        (decision.candidate_id, segment_id),
    ).fetchone()
    if cand is None:
        raise HTTPException(404, "candidate not found")
    pinyin = _pinyin_gen(conn).to_pinyin(cand["candidate_text"])
    conn.execute(
        "UPDATE correction_candidates SET status = 'accepted' WHERE id = ?",
        (cand["id"],),
    )
    conn.execute(
        "UPDATE segments SET corrected_chinese = ?, pinyin = ? WHERE id = ?",
        (cand["candidate_text"], pinyin, segment_id),
    )
    conn.commit()
    return dict(_get_segment(conn, segment_id))


@router.post("/{segment_id}/correction/reject")
def reject_correction(
    segment_id: str,
    decision: CorrectionDecision,
    conn: sqlite3.Connection = Depends(get_db),
):
    seg = _get_segment(conn, segment_id)
    cand = conn.execute(
        "SELECT * FROM correction_candidates WHERE id = ? AND segment_id = ?",
        (decision.candidate_id, segment_id),
    ).fetchone()
    if cand is None:
        raise HTTPException(404, "candidate not found")
    conn.execute(
        "UPDATE correction_candidates SET status = 'rejected' WHERE id = ?",
        (cand["id"],),
    )
    conn.commit()
    return {"rejected": cand["id"]}
