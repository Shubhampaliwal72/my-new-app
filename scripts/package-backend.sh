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
echo "[1/3] Compiling Go backend binary for Linux..."
go build -o messenger-backend main.go

# 2. Cross-compile Windows binary
echo "[2/3] Cross-compiling Go backend executable for Windows (amd64)..."
GOOS=windows GOARCH=amd64 go build -o messenger-backend.exe main.go

# 3. Stage binaries into Electron extraResources
echo "[3/3] Staging backend binaries to Electron resources..."
mkdir -p "$RESOURCES_DIR"
cp messenger-backend "$RESOURCES_DIR/"
cp messenger-backend.exe "$RESOURCES_DIR/"

echo "=========================================="
echo " Go Backend Packaging Complete!           "
echo " Linux:   $RESOURCES_DIR/messenger-backend "
echo " Windows: $RESOURCES_DIR/messenger-backend.exe "
echo "=========================================="
