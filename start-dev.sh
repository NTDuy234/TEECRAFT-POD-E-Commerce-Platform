#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "1. Starting Docker infrastructure (PostgreSQL, Redis, MinIO, Mailpit)..."
docker compose up -d

echo "2. Building backend services..."
npm --prefix teecraft-mock-partners run build
npm --prefix teecraft-api run build

cleanup() {
  echo ""
  echo "Stopping local Node services..."
  kill ${PID_MOCK:-} ${PID_API:-} ${PID_WEB:-} 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "3. Starting Mock Print Factory & 3PL (port 4010)..."
node teecraft-mock-partners/dist/server.js &
PID_MOCK=$!

echo "4. Starting TeeCraft Backend API + BullMQ Worker (port 4000)..."
node teecraft-api/dist/server.js &
PID_API=$!

echo "5. Starting Vite Frontend (port 5173)..."
npm --prefix teecraft-web-app run dev &
PID_WEB=$!

echo ""
echo "All TeeCraft services are running:"
echo "  - Storefront UI:   http://localhost:5173"
echo "  - Backend API:     http://localhost:4000/health"
echo "  - Mock Partners:   http://localhost:4010/health"
echo "  - Mailpit UI:      http://localhost:8025"
echo "  - MinIO Console:   http://localhost:9001"
echo "Press Ctrl+C to stop."

wait
