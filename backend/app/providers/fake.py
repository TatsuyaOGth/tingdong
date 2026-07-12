"""開発用フェイクプロバイダ（TINGDONG_FAKE=1）。

MLX Whisper / Ollama を起動せずに UI 開発・テストを回すための固定応答。
文字起こしはデザインモック 1c の「登山の相談」の会話を返す。
"""

import time

from .base import CorrectionSuggestion, RawSegment

# (start, end, text, avg_logprob, compression_ratio)
# 4件目は avg_logprob が閾値(-0.8)超えで「要確認」になるようにしてある
_FAKE_SEGMENTS = [
    (0.0, 4.0, "你周末有什么打算？", -0.25, 1.4),
    (4.0, 9.0, "我想去爬山，你要不要一起来？", -0.31, 1.5),
    (9.0, 12.0, "好啊，几点出发？", -0.22, 1.2),
    (12.0, 18.0, "早上七点吧，山上人少一点。", -1.15, 1.6),
    (18.0, 22.0, "那我们在地铁站见面吧。", -0.35, 1.4),
    (22.0, 27.0, "记得带水和一些吃的。", -0.41, 1.3),
]

_FAKE_TRANSLATIONS = {
    "你周末有什么打算？": "週末は何か予定ある？",
    "我想去爬山，你要不要一起来？": "山登りに行きたいんだけど、一緒に来る？",
    "好啊，几点出发？": "いいね、何時に出発？",
    "早上七点吧，山上人少一点。": "朝7時にしよう、山の上は人が少なめだから。",
    "那我们在地铁站见面吧。": "じゃあ地下鉄の駅で会おう。",
    "记得带水和一些吃的。": "水と食べ物を忘れずにね。",
}


class FakeTranscriber:
    def __init__(self, delay: float = 0.0):
        self._delay = delay

    def transcribe(
        self, wav_path: str, *, model: str, language: str | None, params: dict
    ) -> list[RawSegment]:
        if self._delay > 0:
            time.sleep(self._delay)
        return [
            {
                "start": s,
                "end": e,
                "text": t,
                "avg_logprob": lp,
                "compression_ratio": cr,
                "no_speech_prob": 0.05,
                "temperature": 0.0,
            }
            for s, e, t, lp, cr in _FAKE_SEGMENTS
        ]


class FakeTranslator:
    def translate(self, texts: list[str], *, src: str, dest: str) -> list[str]:
        return [
            _FAKE_TRANSLATIONS.get(t, f"（フェイク訳）{t}") for t in texts
        ]


class FakeCorrector:
    def suggest_correction(self, text: str, context: str) -> CorrectionSuggestion:
        if "少一点" in text:
            return {
                "text": text.replace("人少一点", "人会少一点"),
                "reason": "直後の「会」の聞き落としの可能性（文脈上自然）",
            }
        return {"text": text, "reason": "補正の必要はなさそうです"}
