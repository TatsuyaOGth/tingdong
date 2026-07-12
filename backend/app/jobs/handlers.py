"""ジョブ本体。ワーカースレッド上で実行される（同時実行1）。"""

import json
import multiprocessing
import tempfile
import uuid
from pathlib import Path

from .. import config
from ..db import connect, now_iso
from ..providers import get_corrector, get_translator
from ..providers.pinyin_pypinyin import PypinyinGenerator
from ..services import risk
from .queue import Job, JobQueue
from .transcribe_child import child_transcribe


def _dictionary_entries(conn) -> list[tuple[str, str]]:
    rows = conn.execute("SELECT hanzi, pinyin FROM pinyin_dictionary").fetchall()
    return [(r["hanzi"], r["pinyin"]) for r in rows]


def _ollama_settings(conn) -> tuple[str | None, bool]:
    """翻訳・補正に使うモデルと思考モード設定を app_settings から取得する。"""
    row = conn.execute(
        "SELECT ollama_model, ollama_think FROM app_settings WHERE id = 'default'"
    ).fetchone()
    if row is None:
        return None, False
    return row["ollama_model"], bool(row["ollama_think"])


def _set_run_status(conn, run_id: str, status: str) -> None:
    conn.execute(
        "UPDATE transcription_runs SET status = ? WHERE id = ?", (status, run_id)
    )
    conn.commit()


# -- 文字起こし（仕様5.2 → 5.5 risk → 5.3 pinyin を1ジョブで） -------------


def handle_transcribe(jq: JobQueue, job: Job) -> None:
    run_id = job.payload["run_id"]
    conn = connect()
    try:
        run = conn.execute(
            "SELECT t.*, r.normalized_path FROM transcription_runs t"
            " JOIN recordings r ON r.id = t.recording_id WHERE t.id = ?",
            (run_id,),
        ).fetchone()
        if run is None:
            return
        if run["status"] == "canceled" or jq.is_cancelled(run_id):
            if run["status"] != "canceled":
                _set_run_status(conn, run_id, "canceled")
            return
        _set_run_status(conn, run_id, "running")

        params = json.loads(run["params_json"] or "{}")
        with tempfile.NamedTemporaryFile(
            suffix=".json", delete=False, mode="w"
        ) as tmp:
            out_path = tmp.name
        try:
            ctx = multiprocessing.get_context("spawn")
            proc = ctx.Process(
                target=child_transcribe,
                args=(
                    run["normalized_path"],
                    run["whisper_model"],
                    run["language_hint"],
                    params,
                    config.FAKE,
                    config.FAKE_DELAY,
                    out_path,
                ),
                daemon=True,
            )
            jq.set_current_proc(run_id, proc)
            proc.start()
            while proc.is_alive():
                proc.join(0.3)
                if jq.is_cancelled(run_id):
                    proc.terminate()
                    proc.join(10)
                    _set_run_status(conn, run_id, "canceled")
                    return
            if jq.is_cancelled(run_id):
                _set_run_status(conn, run_id, "canceled")
                return
            if proc.exitcode != 0:
                _set_run_status(conn, run_id, "failed")
                return
            with open(out_path, encoding="utf-8") as f:
                raw_segments = json.load(f)
        finally:
            jq.clear_current_proc()
            Path(out_path).unlink(missing_ok=True)

        pinyin_gen = PypinyinGenerator(_dictionary_entries(conn))
        for i, seg in enumerate(raw_segments):
            metrics = {
                "avg_logprob": seg.get("avg_logprob"),
                "compression_ratio": seg.get("compression_ratio"),
                "no_speech_prob": seg.get("no_speech_prob"),
                "temperature": seg.get("temperature"),
            }
            risk_score, risk_json = risk.assess(metrics)
            conn.execute(
                "INSERT INTO segments (id, run_id, seq, start_time, end_time,"
                " raw_chinese, pinyin, risk_score, risk_json, metrics_json)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    str(uuid.uuid4()),
                    run_id,
                    i,
                    seg["start"],
                    seg["end"],
                    seg["text"],
                    pinyin_gen.to_pinyin(seg["text"]),
                    risk_score,
                    risk_json,
                    json.dumps(metrics, ensure_ascii=False),
                ),
            )
        _set_run_status(conn, run_id, "done")
    except Exception:
        _set_run_status(conn, run_id, "failed")
        raise
    finally:
        jq.clear_cancelled(run_id)
        conn.close()


# -- 翻訳（仕様5.4: 文字起こしと独立の後処理） -----------------------------


def handle_translate(jq: JobQueue, job: Job) -> None:
    run_id = job.payload["run_id"]
    scope = job.payload["scope"]
    segment_ids = job.payload.get("segment_ids") or []
    conn = connect()
    try:
        if scope == "selected":
            # 明示指定は japanese_manual=1 でも上書きする（編集モードの再翻訳）
            placeholders = ",".join("?" for _ in segment_ids)
            rows = conn.execute(
                f"SELECT * FROM segments WHERE run_id = ? AND id IN ({placeholders})"
                " ORDER BY seq",
                (run_id, *segment_ids),
            ).fetchall() if segment_ids else []
        elif scope == "untranslated":
            rows = conn.execute(
                "SELECT * FROM segments WHERE run_id = ? AND japanese_manual = 0"
                " AND (japanese IS NULL OR japanese = '') ORDER BY seq",
                (run_id,),
            ).fetchall()
        else:  # all（手動編集済みは自動上書きしない）
            rows = conn.execute(
                "SELECT * FROM segments WHERE run_id = ? AND japanese_manual = 0"
                " ORDER BY seq",
                (run_id,),
            ).fetchall()

        model, think = _ollama_settings(conn)
        translator = get_translator(model=model, think=think)
        for row in rows:
            text = row["corrected_chinese"] or row["raw_chinese"]
            translated = translator.translate([text], src="zh", dest="ja")[0]
            # 1件ずつコミットして進捗がポーリングに反映されるようにする
            conn.execute(
                "UPDATE segments SET japanese = ?, japanese_manual = 0 WHERE id = ?",
                (translated, row["id"]),
            )
            conn.commit()
        job.result = {"translated": len(rows)}
    finally:
        conn.close()


# -- 補正候補生成（仕様5.6, Ollama・任意） ---------------------------------


def handle_correct(jq: JobQueue, job: Job) -> None:
    segment_id = job.payload["segment_id"]
    conn = connect()
    try:
        seg = conn.execute(
            "SELECT * FROM segments WHERE id = ?", (segment_id,)
        ).fetchone()
        if seg is None:
            job.error = "segment not found"
            return
        # 前後区間を文脈として渡す
        neighbors = conn.execute(
            "SELECT seq, raw_chinese, corrected_chinese FROM segments"
            " WHERE run_id = ? AND seq BETWEEN ? AND ? ORDER BY seq",
            (seg["run_id"], seg["seq"] - 1, seg["seq"] + 1),
        ).fetchall()
        context = "\n".join(
            (n["corrected_chinese"] or n["raw_chinese"]) for n in neighbors
        )
        text = seg["corrected_chinese"] or seg["raw_chinese"]
        model, think = _ollama_settings(conn)
        suggestion = get_corrector(model=model, think=think).suggest_correction(
            text, context
        )
        candidate = {
            "id": str(uuid.uuid4()),
            "segment_id": segment_id,
            "candidate_text": suggestion["text"],
            "reason": suggestion.get("reason") or "",
            "status": "suggested",
            "created_at": now_iso(),
        }
        conn.execute(
            "INSERT INTO correction_candidates"
            " (id, segment_id, candidate_text, reason, status, created_at)"
            " VALUES (:id, :segment_id, :candidate_text, :reason, :status, :created_at)",
            candidate,
        )
        conn.commit()
        job.result = candidate
    finally:
        conn.close()
