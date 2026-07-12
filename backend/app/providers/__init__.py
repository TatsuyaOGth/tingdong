"""プロバイダの選択（仕様第4章: 差し替え可能なインターフェース）。

初期実装は各1実装のみ。TINGDONG_FAKE=1 でフェイクに切り替わる。
"""

from .. import config
from .base import LlmCorrector, PinyinGenerator, Transcriber, Translator


def get_transcriber(fake: bool | None = None) -> Transcriber:
    if config.FAKE if fake is None else fake:
        from .fake import FakeTranscriber

        return FakeTranscriber(delay=config.FAKE_DELAY)
    from .whisper_mlx import MlxWhisperTranscriber

    return MlxWhisperTranscriber()


def get_translator(model: str | None = None, think: bool = False) -> Translator:
    if config.FAKE:
        from .fake import FakeTranslator

        return FakeTranslator()
    from .ollama import OllamaTranslator

    return OllamaTranslator(model=model, think=think)


def get_corrector(model: str | None = None, think: bool = False) -> LlmCorrector:
    if config.FAKE:
        from .fake import FakeCorrector

        return FakeCorrector()
    from .ollama import OllamaCorrector

    return OllamaCorrector(model=model, think=think)


def get_pinyin_generator(
    dictionary: list[tuple[str, str]] | None = None,
) -> PinyinGenerator:
    from .pinyin_pypinyin import PypinyinGenerator

    return PypinyinGenerator(dictionary)
