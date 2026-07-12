"""プロバイダインターフェース（仕様第4章）。"""

from typing import Protocol, TypedDict


class RawSegment(TypedDict, total=False):
    start: float
    end: float
    text: str
    avg_logprob: float | None
    compression_ratio: float | None
    no_speech_prob: float | None
    temperature: float | None


class Transcriber(Protocol):
    def transcribe(
        self, wav_path: str, *, model: str, language: str | None, params: dict
    ) -> list[RawSegment]: ...


class Translator(Protocol):
    def translate(self, texts: list[str], *, src: str, dest: str) -> list[str]: ...


class PinyinGenerator(Protocol):
    def to_pinyin(self, text: str) -> str: ...


class CorrectionSuggestion(TypedDict):
    text: str
    reason: str


class LlmCorrector(Protocol):
    def suggest_correction(self, text: str, context: str) -> CorrectionSuggestion: ...
