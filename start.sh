#!/bin/bash
# tingdong 起動スクリプト（仕様第11章: 1コマンドで FastAPI + Next.js を起動）
#
#   ./start.sh                   # 通常起動（MLX Whisper / Ollama を使用）
#   TINGDONG_FAKE=1 ./start.sh   # フェイクプロバイダで起動（開発用）
set -euo pipefail
cd "$(dirname "$0")"

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

# 同一Wi-Fi内のiPhoneからアクセスするためのLAN IPを表示
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "localhost")

BACKEND_PID=""
FRONTEND_PID=""
cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "停止しています..."
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

# フロントは本番ビルドがあれば next start、なければビルドしてから起動
if [ ! -d frontend/.next ] || [ frontend/package.json -nt frontend/.next ]; then
  echo "── frontend をビルドしています（初回のみ）..."
  (cd frontend && npm run build)
fi

echo "── backend (FastAPI) : http://${LAN_IP}:${BACKEND_PORT}"
(cd backend && exec uv run uvicorn app.main:app --host 0.0.0.0 --port "${BACKEND_PORT}") &
BACKEND_PID=$!

echo "── frontend (Next.js): http://${LAN_IP}:${FRONTEND_PORT}"
(cd frontend && exec npx next start -H 0.0.0.0 -p "${FRONTEND_PORT}") &
FRONTEND_PID=$!

echo ""
echo "iPhone からは同一Wi-Fiで http://${LAN_IP}:${FRONTEND_PORT} を開いてください"
echo "終了は Ctrl+C"
echo ""

# どちらかが落ちたら全体を止める（macOS標準の bash 3.2 でも動くポーリング監視）
while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$FRONTEND_PID" 2>/dev/null; do
  sleep 1
done
