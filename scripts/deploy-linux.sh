#!/usr/bin/env bash
# TourForge — Linux One-Click Docker Compose Deployment Script
# Usage: chmod +x scripts/deploy-linux.sh && ./scripts/deploy-linux.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=============================================="
echo "  TourForge · One-Click Docker Deployment"
echo "=============================================="

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] Docker is not installed. Please install Docker first."
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "[ERROR] Docker Compose v2 plugin is required (docker compose)."
  exit 1
fi

if [ ! -f ".env" ]; then
  echo "[INFO] Creating .env from .env.example ..."
  cp .env.example .env
  # Generate a strong random APP_SECRET automatically
  RAND_SECRET="$(tr -dc 'A-Za-z0-9' </dev/urandom | head -c 40 || echo 'tourforge-prod-secret-please-change')"
  sed -i "s|^APP_SECRET=.*|APP_SECRET=${RAND_SECRET}|g" .env
  sed -i "s|^APP_ENV=.*|APP_ENV=prod|g" .env
  echo "[INFO] Generated .env with random APP_SECRET."
  echo "[TIP]  LLM & Map API keys can be configured securely in the Admin UI after startup."
fi

echo "[INFO] Building and starting containers..."
docker compose up --build -d

echo ""
echo "=============================================="
echo "  TourForge is running!"
echo "  Frontend : http://<your-server-ip>:5174"
echo "  API Docs : http://<your-server-ip>:8000/docs"
echo "  Admin    : admin / admin@2026 (change password immediately)"
echo "=============================================="
