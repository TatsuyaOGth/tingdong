# 听懂 tingdong — 中国語会話学習アプリ

実際の会話の録音を文字起こしし、区間ごとに原文（ピンイン付き）・日本語訳を見ながら聞き返せる、個人利用向けのWebアプリ。仕様は [Issue #1（仕様書 v0.2）](../../issues/1)、UIモックは [docs/ui-mock.html](docs/ui-mock.html) を参照。

コア体験: **録音 → 文字起こし → 区間ごとに原文・ピンイン・日本語訳を表示 → その区間を聞き返す**

## 構成

- **frontend/** — Next.js (App Router, TypeScript, Tailwind CSS)。`/api/*` を FastAPI にプロキシ
- **backend/** — Python + FastAPI + SQLite。uv でパッケージ管理
  - FFmpeg（mono/16kHz正規化）→ MLX Whisper（文字起こし）→ 簡易低信頼判定 → pypinyin＋ユーザー辞書（ピンイン）
  - 翻訳・補正候補は Ollama（ローカル）。ジョブキューは同時実行1で Whisper と Ollama を排他
- **data/** — SQLite・音声・生成物（gitignore対象）

## 必要なもの

- macOS (Apple Silicon) / [uv](https://docs.astral.sh/uv/) / Node.js 20+ / FFmpeg（`brew install ffmpeg`）
- 文字起こし: MLX Whisper（初回実行時にモデルを自動ダウンロード）
- 翻訳・補正: [Ollama](https://ollama.com)（`ollama pull qwen2.5:7b-instruct` などモデルは任意。使用モデルは設定画面で指定・保存できる）

## セットアップと起動

```bash
cd backend && uv sync && cd ..
cd frontend && npm install && cd ..

./start.sh
```

- Mac では http://localhost:3000
- iPhone からは同一Wi-Fiで `http://<MacのIP>:3000`（start.sh がIPを表示）

開発時:

```bash
# バックエンド（フェイクプロバイダ: Whisper/Ollama不要で固定データを返す）
cd backend && TINGDONG_FAKE=1 uv run uvicorn app.main:app --port 8000

# フロントエンド
cd frontend && npm run dev
```

### 環境変数

| 変数 | 既定値 | 説明 |
| --- | --- | --- |
| `TINGDONG_DATA_DIR` | `./data` | SQLite・音声の保存先 |
| `TINGDONG_FAKE` | - | `1` で開発用フェイクプロバイダ（固定の文字起こし・翻訳） |
| `TINGDONG_FAKE_DELAY` | `0` | フェイク文字起こしの擬似処理秒数 |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama のURL |
| `OLLAMA_MODEL` | `qwen2.5:7b-instruct` | 翻訳・補正モデルの初期値（起動後は設定画面で変更・保存） |
| `TINGDONG_WHISPER_MODEL` | `mlx-community/whisper-large-v3` | デフォルト設定のシード値（起動後は設定画面で変更） |

## テスト

```bash
cd backend && uv run pytest      # フェイクプロバイダで全パイプラインを検証
cd frontend && npm run lint && npm run build
```

## メモ・既知の制約

- 認証なし・同一LAN前提（仕様第9章）。インターネットには公開しないこと
- iOS Safari は `playbackRate` 0.5 未満をクランプする場合がある（0.25×は実機確認）
- 低信頼判定の閾値（`avg_logprob < -0.8` / `compression_ratio > 2.2`）は初期値。実録音で校正する（backend/app/services/risk.py）
- ピンイン辞書の変更を既存録音へ反映するには、学習画面の⋯メニュー「ピンインを再生成」を実行
- 翻訳・補正は既定で思考モードを抑止（`think: false`）する。qwen3系などの thinking モデルでも高速に動くが、設定画面の「思考モード（think）を許可」で有効化もできる（think非対応モデルには自動でパラメータを外して再試行）
