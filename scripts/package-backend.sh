#!/usr/bin/env bash
set -e

echo "=========================================="
echo " Packaging Lymora LAN Go Backend          "
echo "=========================================="

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend-go"
RESOURCES_DIR="$ROOT_DIR/electron/resources/backend"

cd "$BACKEND_DIR"

# 1. Build Linux native binary
echo "[1/3] Compiling Go backend binary for Linux with stripped symbols..."
go build -ldflags="-s -w" -trimpath -o messenger-backend ./cmd/messenger

# 2. Cross-compile Windows binary
echo "[2/3] Cross-compiling Go backend executable for Windows (amd64) with stripped symbols..."
node "$ROOT_DIR/scripts/build-backend.cjs"

# 3. Stage Windows binary into Electron extraResources
echo "[3/3] Staging Windows backend binary to Electron resources..."
mkdir -p "$RESOURCES_DIR"
node "$ROOT_DIR/scripts/stage-backend.cjs"

echo "=========================================="
echo " Go Backend Packaging Complete!           "
echo " Linux:   $RESOURCES_DIR/messenger-backend "
echo " Windows: $RESOURCES_DIR/messenger-backend.exe "
echo "=========================================="
