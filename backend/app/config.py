"""環境変数ベースの設定。"""

import os
from pathlib import Path

# リポジトリルートの data/ をデフォルトに（backend/ から見て1つ上）
_default_data = Path(__file__).resolve().parent.parent.parent / "data"

DATA_DIR = Path(os.environ.get("TINGDONG_DATA_DIR", str(_default_data)))
RECORDINGS_DIR = DATA_DIR / "recordings"
DB_PATH = DATA_DIR / "tingdong.db"

# MLX Whisper / Ollama を使わず固定データで動かす開発モード
FAKE = os.environ.get("TINGDONG_FAKE", "") == "1"
# フェイク文字起こしの擬似処理時間（秒）。E2Eで「文字起こし中」を観察する用
FAKE_DELAY = float(os.environ.get("TINGDONG_FAKE_DELAY", "0"))

OLLAMA_BASE_URL = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
# 仕様13章「残った課題」: 翻訳・補正モデルは実測で選定する前提。初期値のみ置く
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen2.5:7b-instruct")

# デフォルト文字起こし設定の初期値（app_settings のシード値）
DEFAULT_WHISPER_MODEL = os.environ.get(
    "TINGDONG_WHISPER_MODEL", "mlx-community/whisper-large-v3"
)
DEFAULT_LANGUAGE_HINT = "zh"
# temperatureは指定しない（mlx_whisper既定のフォールバック列 (0.0, 0.2, ...) に任せる）。
# condition_on_previous_text=false で、ハルシネーションした文言が後続区間の
# プロンプトに連鎖してループするのを防ぐ
DEFAULT_PARAMS_JSON = '{"condition_on_previous_text": false}'

ALLOWED_AUDIO_EXTS = {".m4a", ".mp3", ".wav"}
