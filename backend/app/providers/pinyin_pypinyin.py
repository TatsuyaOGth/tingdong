"""pypinyin（声調記号）＋ユーザー辞書照合によるピンイン生成（仕様5.3）。

辞書は最長一致・左から順に適用し、一致した語のピンインを辞書値で置換する。
"""

import re

from pypinyin import Style, pinyin

# 全角句読点 → 半角（ピンイン行の見た目を整える）
_PUNCT_MAP = str.maketrans(
    {"，": ",", "。": ".", "？": "?", "！": "!", "、": ",", "；": ";", "：": ":"}
)
# これらの前の空白は詰める
_ATTACH_RE = re.compile(r"\s+([,.?!;:])")


class PypinyinGenerator:
    def __init__(self, dictionary: list[tuple[str, str]] | None = None):
        """dictionary: (hanzi, pinyin) のリスト。長い語を優先して照合する。"""
        self._dict = sorted(dictionary or [], key=lambda e: len(e[0]), reverse=True)

    def to_pinyin(self, text: str) -> str:
        parts: list[str] = []
        pos = 0
        buf_start = 0  # 辞書に一致しなかった区間の先頭
        while pos < len(text):
            matched = None
            for hanzi, py in self._dict:
                if hanzi and text.startswith(hanzi, pos):
                    matched = (hanzi, py)
                    break
            if matched:
                if buf_start < pos:
                    parts.append(self._convert(text[buf_start:pos]))
                parts.append(matched[1])
                pos += len(matched[0])
                buf_start = pos
            else:
                pos += 1
        if buf_start < len(text):
            parts.append(self._convert(text[buf_start:]))
        joined = " ".join(p for p in parts if p)
        joined = joined.translate(_PUNCT_MAP)
        return _ATTACH_RE.sub(r"\1", joined).strip()

    def _convert(self, run: str) -> str:
        # run 単位で pypinyin に渡す（フレーズ辞書による多音字処理を活かす）
        tokens = pinyin(run, style=Style.TONE, errors="default")
        return " ".join(t[0] for t in tokens if t and t[0].strip())
