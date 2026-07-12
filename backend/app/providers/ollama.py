"""Ollama（ローカル）による翻訳・補正候補生成。

クラウド切替時も送るのは文字起こしテキストのみ（音声は送らない）という
方針（仕様第4章）に合わせ、ここでもテキストだけを扱う。
"""

import json

import httpx

from .. import config
from .base import CorrectionSuggestion

_TIMEOUT = httpx.Timeout(300.0, connect=10.0)


def _chat(messages: list[dict], *, force_json: bool = False) -> str:
    payload: dict = {
        "model": config.OLLAMA_MODEL,
        "messages": messages,
        "stream": False,
    }
    if force_json:
        payload["format"] = "json"
    resp = httpx.post(
        f"{config.OLLAMA_BASE_URL}/api/chat", json=payload, timeout=_TIMEOUT
    )
    resp.raise_for_status()
    return resp.json()["message"]["content"].strip()


class OllamaTranslator:
    def translate(self, texts: list[str], *, src: str, dest: str) -> list[str]:
        results = []
        for text in texts:
            content = _chat(
                [
                    {
                        "role": "system",
                        "content": (
                            "あなたは中国語の日常会話を日本語に翻訳する翻訳者です。"
                            "入力された中国語の発話を自然な日本語に翻訳し、"
                            "翻訳文のみを出力してください。説明や注釈は不要です。"
                        ),
                    },
                    {"role": "user", "content": text},
                ]
            )
            results.append(content)
        return results


class OllamaCorrector:
    def suggest_correction(self, text: str, context: str) -> CorrectionSuggestion:
        content = _chat(
            [
                {
                    "role": "system",
                    "content": (
                        "あなたは中国語の音声認識結果を校正するアシスタントです。"
                        "対象の文について、聞き間違い・同音異義語・脱落の可能性を"
                        "文脈から検討し、補正案を出してください。"
                        '必ず {"text": "補正後の中国語", "reason": "補正理由(日本語)"} '
                        "というJSONのみで答えてください。補正が不要な場合は text に"
                        "元の文をそのまま入れてください。"
                    ),
                },
                {
                    "role": "user",
                    "content": f"前後の文脈:\n{context}\n\n対象の文:\n{text}",
                },
            ],
            force_json=True,
        )
        try:
            data = json.loads(content)
            return {
                "text": str(data.get("text") or text),
                "reason": str(data.get("reason") or ""),
            }
        except (json.JSONDecodeError, TypeError):
            # JSONで返らなかった場合は応答全体を補正案として扱う
            return {"text": content or text, "reason": ""}
