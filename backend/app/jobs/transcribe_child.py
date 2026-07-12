"""文字起こしの子プロセスエントリポイント。

multiprocessing(spawn) で実行されるため、このモジュールは import 時に
DB や FastAPI に触れない。結果は JSON ファイル経由で親へ渡す。
キャンセル = 親からの terminate()。
"""

import json


def child_transcribe(
    wav_path: str,
    model: str,
    language: str | None,
    params: dict,
    fake: bool,
    fake_delay: float,
    out_path: str,
) -> None:
    if fake:
        from app.providers.fake import FakeTranscriber

        transcriber = FakeTranscriber(delay=fake_delay)
    else:
        from app.providers.whisper_mlx import MlxWhisperTranscriber

        transcriber = MlxWhisperTranscriber()
    segments = transcriber.transcribe(
        wav_path, model=model, language=language, params=params
    )
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(segments, f, ensure_ascii=False)
