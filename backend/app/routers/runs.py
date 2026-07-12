"""文字起こし実行(run): 状態 / キャンセル / 区間取得 / ピンイン / 翻訳。"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from ..db import get_db
from ..jobs.queue import Job, job_queue
from ..providers.pinyin_pypinyin import PypinyinGenerator
from ..schemas import TranslateRequest

router = APIRouter(prefix="/runs", tags=["runs"])


def _get_run(conn: sqlite3.Connection, run_id: str) -> sqlite3.Row:
    run = conn.execute(
        "SELECT * FROM transcription_runs WHERE id = ?", (run_id,)
    ).fetchone()
    if run is None:
        raise HTTPException(404, "run not found")
    return run


@router.get("/{run_id}")
def get_run(run_id: str, conn: sqlite3.Connection = Depends(get_db)):
    run = _get_run(conn, run_id)
    return {
        **dict(run),
        "busy": job_queue.run_busy(run_id),
        # 翻訳など非同期ジョブの最終エラー（UIでトースト表示する）
        "last_error": job_queue.get_error(run_id),
    }


@router.post("/{run_id}/cancel")
def cancel_run(run_id: str, conn: sqlite3.Connection = Depends(get_db)):
    """実行中ジョブのキャンセル。部分結果は破棄される（仕様5.2）。"""
    run = _get_run(conn, run_id)
    if run["status"] not in ("queued", "running"):
        return dict(run)
    job_queue.cancel_run(run_id)
    if run["status"] == "queued":
        # キュー内ならこの場で確定。実行中はワーカー側が canceled に更新する
        conn.execute(
            "UPDATE transcription_runs SET status = 'canceled' WHERE id = ?",
            (run_id,),
        )
        conn.commit()
    return dict(_get_run(conn, run_id))


@router.get("/{run_id}/segments")
def list_segments(run_id: str, conn: sqlite3.Connection = Depends(get_db)):
    """区間一覧（信頼度・補正候補つき）。学習画面の直接のデータソース。"""
    _get_run(conn, run_id)
    segments = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM segments WHERE run_id = ? ORDER BY seq", (run_id,)
        ).fetchall()
    ]
    candidates = conn.execute(
        "SELECT c.* FROM correction_candidates c"
        " JOIN segments s ON s.id = c.segment_id WHERE s.run_id = ?"
        " ORDER BY c.created_at",
        (run_id,),
    ).fetchall()
    by_segment: dict[str, list[dict]] = {}
    for c in candidates:
        by_segment.setdefault(c["segment_id"], []).append(dict(c))
    for seg in segments:
        seg["candidates"] = by_segment.get(seg["id"], [])
    return segments


@router.post("/{run_id}/pinyin")
def regenerate_pinyin(run_id: str, conn: sqlite3.Connection = Depends(get_db)):
    """全区間のピンインを現在原文から再生成（辞書照合込み、仕様5.3）。"""
    _get_run(conn, run_id)
    entries = [
        (r["hanzi"], r["pinyin"])
        for r in conn.execute("SELECT hanzi, pinyin FROM pinyin_dictionary").fetchall()
    ]
    gen = PypinyinGenerator(entries)
    rows = conn.execute(
        "SELECT id, raw_chinese, corrected_chinese FROM segments WHERE run_id = ?",
        (run_id,),
    ).fetchall()
    for row in rows:
        text = row["corrected_chinese"] or row["raw_chinese"]
        conn.execute(
            "UPDATE segments SET pinyin = ? WHERE id = ?",
            (gen.to_pinyin(text), row["id"]),
        )
    conn.commit()
    return {"regenerated": len(rows)}


@router.post("/{run_id}/translate", status_code=202)
def translate(
    run_id: str,
    req: TranslateRequest,
    conn: sqlite3.Connection = Depends(get_db),
):
    """翻訳ジョブの投入（範囲: all / untranslated / selected、仕様5.4, 14.5）。"""
    _get_run(conn, run_id)
    if req.scope == "selected" and not req.segment_ids:
        raise HTTPException(400, "segment_ids is required for scope=selected")
    job_queue.enqueue(
        Job(
            kind="translate",
            payload={
                "run_id": run_id,
                "scope": req.scope,
                "segment_ids": req.segment_ids,
            },
            run_id=run_id,
        )
    )
    return {"queued": True, "scope": req.scope}
