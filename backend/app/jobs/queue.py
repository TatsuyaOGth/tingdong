"""インプロセスのジョブキュー（同時実行1・逐次処理、仕様第2章・第10章）。

Whisper と Ollama を同時に動かさないことを、ワーカースレッド1本という
構造で保証する。文字起こしの実処理は子プロセスで走らせ、キャンセルは
その terminate() で実現する（jobs/handlers.py 参照）。
"""

import queue as queue_mod
import threading
import traceback
import uuid
from dataclasses import dataclass, field


@dataclass
class Job:
    kind: str  # "transcribe" | "translate" | "correct"
    payload: dict
    run_id: str | None = None  # 進捗表示用の紐付け（correct は segment の run）
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    done: threading.Event = field(default_factory=threading.Event)
    result: dict | None = None
    error: str | None = None


class JobQueue:
    def __init__(self):
        self._q: queue_mod.Queue[Job] = queue_mod.Queue()
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._cancelled: set[str] = set()  # run_id
        self._current_proc = None  # 実行中の文字起こし子プロセス
        self._current_run: str | None = None
        # run_id -> {kind: 個数}（queued + running。UIの進捗ポーリング用）
        self._pending: dict[str, dict[str, int]] = {}
        self._transcribe_count = 0
        # run_id -> 最後に失敗したジョブの情報。翻訳失敗などをUIへ届ける。
        # seq はフロント側の「既に通知済みか」判定用の単調増加カウンタ
        self._errors: dict[str, dict] = {}
        self._error_seq = 0

    # -- 公開API ---------------------------------------------------------

    def start(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()

    def enqueue(self, job: Job) -> Job:
        with self._lock:
            if job.run_id:
                kinds = self._pending.setdefault(job.run_id, {})
                kinds[job.kind] = kinds.get(job.kind, 0) + 1
            if job.kind == "transcribe":
                self._transcribe_count += 1
        self._q.put(job)
        return job

    def run_busy(self, run_id: str) -> dict[str, bool]:
        with self._lock:
            kinds = self._pending.get(run_id, {})
            return {
                "transcribe": kinds.get("transcribe", 0) > 0,
                "translate": kinds.get("translate", 0) > 0,
                "correct": kinds.get("correct", 0) > 0,
            }

    def transcribe_busy(self) -> bool:
        with self._lock:
            return self._transcribe_count > 0

    def get_error(self, run_id: str) -> dict | None:
        with self._lock:
            err = self._errors.get(run_id)
            return dict(err) if err else None

    def _record_error(self, run_id: str, kind: str, message: str) -> None:
        with self._lock:
            self._error_seq += 1
            self._errors[run_id] = {
                "message": message[:300],
                "kind": kind,
                "seq": self._error_seq,
            }

    def cancel_run(self, run_id: str) -> None:
        """キュー内なら実行前スキップ、実行中なら子プロセスを止める。"""
        with self._lock:
            self._cancelled.add(run_id)
            if self._current_run == run_id and self._current_proc is not None:
                try:
                    self._current_proc.terminate()
                except (OSError, ValueError):
                    pass

    def is_cancelled(self, run_id: str) -> bool:
        with self._lock:
            return run_id in self._cancelled

    def clear_cancelled(self, run_id: str) -> None:
        with self._lock:
            self._cancelled.discard(run_id)

    # -- ワーカーからハンドラが使う --------------------------------------

    def set_current_proc(self, run_id: str, proc) -> None:
        with self._lock:
            self._current_run = run_id
            self._current_proc = proc

    def clear_current_proc(self) -> None:
        with self._lock:
            self._current_run = None
            self._current_proc = None

    # -- ワーカー ---------------------------------------------------------

    def _worker(self) -> None:
        from . import handlers  # 循環importを避けるため遅延

        dispatch = {
            "transcribe": handlers.handle_transcribe,
            "translate": handlers.handle_translate,
            "correct": handlers.handle_correct,
        }
        while True:
            job = self._q.get()
            try:
                dispatch[job.kind](self, job)
                if job.error and job.run_id:
                    self._record_error(job.run_id, job.kind, job.error)
            except Exception as exc:
                job.error = f"{type(exc).__name__}: {exc}"
                if job.run_id:
                    self._record_error(job.run_id, job.kind, job.error)
                print(f"[jobqueue] {job.kind} failed:\n{traceback.format_exc()}")
            finally:
                with self._lock:
                    if job.run_id and job.run_id in self._pending:
                        kinds = self._pending[job.run_id]
                        kinds[job.kind] = max(0, kinds.get(job.kind, 1) - 1)
                        if all(v == 0 for v in kinds.values()):
                            del self._pending[job.run_id]
                    if job.kind == "transcribe":
                        self._transcribe_count = max(0, self._transcribe_count - 1)
                job.done.set()
                self._q.task_done()


job_queue = JobQueue()
