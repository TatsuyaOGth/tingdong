"""APIリクエストボディの Pydantic モデル。"""

from typing import Literal

from pydantic import BaseModel


class TranscribeRequest(BaseModel):
    # 未指定の項目は app_settings のデフォルト値を使う（仕様14.2）
    whisper_model: str | None = None
    language_hint: str | None = None
    params_json: str | None = None


class TranslateRequest(BaseModel):
    scope: Literal["all", "untranslated", "selected"]
    segment_ids: list[str] = []


class SegmentPatch(BaseModel):
    corrected_chinese: str | None = None
    pinyin: str | None = None
    japanese: str | None = None
    learning_status: Literal["none", "review"] | None = None
    note: str | None = None


class CorrectionDecision(BaseModel):
    candidate_id: str


class DictionaryEntryIn(BaseModel):
    hanzi: str
    pinyin: str
    context: str | None = None


class SettingsIn(BaseModel):
    whisper_model: str
    language_hint: str | None = None
    params_json: str = "{}"
    # 翻訳・補正（Ollama）の設定。think=False で思考モードを抑止（速度優先）
    ollama_model: str | None = None
    ollama_think: bool = False
