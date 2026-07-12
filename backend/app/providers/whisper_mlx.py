"""MLX Whisper による文字起こし。子プロセス内で実行される前提。"""

from .base import RawSegment

# transcribe() の decode オプションとして渡してよいキー
_ALLOWED_PARAMS = {
    "temperature",
    "initial_prompt",
    "no_speech_threshold",
    "logprob_threshold",
    "compression_ratio_threshold",
    "condition_on_previous_text",
}


class MlxWhisperTranscriber:
    def transcribe(
        self, wav_path: str, *, model: str, language: str | None, params: dict
    ) -> list[RawSegment]:
        import mlx_whisper  # 重いので遅延import（フェイクモードでは読み込まない）

        options = {k: v for k, v in params.items() if k in _ALLOWED_PARAMS}
        if language:
            options["language"] = language
        result = mlx_whisper.transcribe(
            wav_path, path_or_hf_repo=model, **options
        )
        segments: list[RawSegment] = []
        for seg in result.get("segments", []):
            text = (seg.get("text") or "").strip()
            if not text:
                continue
            segments.append(
                {
                    "start": float(seg["start"]),
                    "end": float(seg["end"]),
                    "text": text,
                    "avg_logprob": seg.get("avg_logprob"),
                    "compression_ratio": seg.get("compression_ratio"),
                    "no_speech_prob": seg.get("no_speech_prob"),
                    "temperature": seg.get("temperature"),
                }
            )
        return segments
