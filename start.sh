#!/bin/bash
# tingdong 起動スクリプト（仕様第11章: 1コマンドで FastAPI + Next.js を起動）
#
#   ./start.sh          # 通常起動（MLX Whisper / Ollama を使用）
#   TINGDONG_FAKE=1 ./start.sh   # フェイクプロバイダで起動（開発用）
set -euo pipefail
cd "$(dirname "$0")"

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

# 同一Wi-Fi内のiPhoneからアクセスするためのLAN IPを表示
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "localhost")

cleanup() {
  echo ""
  echo "停止しています..."
  kill 0 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "── backend (FastAPI) : http://${LAN_IP}:${BACKEND_PORT}"
(cd backend && exec uv run uvicorn app.main:app --host 0.0.0.0 --port "${BACKEND_PORT}") &

# フロントは本番ビルドがあれば next start、なければビルドしてから起動
cd frontend
if [ ! -d .next ] || [ package.json -nt .next ]; then
  echo "── frontend をビルドしています（初回のみ）..."
  npm run build
fi
echo "── frontend (Next.js): http://${LAN_IP}:${FRONTEND_PORT}"
echo ""
echo "iPhone からは同一Wi-Fiで http://${LAN_IP}:${FRONTEND_PORT} を開いてください"
echo ""
exec npx next start -H 0.0.0.0 -p "${FRONTEND_PORT}"
