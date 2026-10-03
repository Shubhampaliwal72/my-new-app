#!/usr/bin/env bash
set -e

echo "=========================================="
echo " Packaging Lymora LAN Spring Boot Backend "
echo "=========================================="

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"

cd "$BACKEND_DIR"

# 1. Build Production Spring Boot JAR
echo "[1/3] Building Spring Boot 1.0.0 JAR via Maven..."
mvn clean package -DskipTests

# 2. Build Minimal Bundled JRE via jlink
echo "[2/3] Generating minimal runtime JRE via jlink..."
rm -rf target/custom-jre

jlink --no-header-files \
      --no-man-pages \
      --compress=2 \
      --add-modules java.base,java.logging,java.naming,java.desktop,java.management,java.security.jgss,java.instrument,java.sql,jdk.unsupported \
      --output target/custom-jre

echo "Custom JRE generated at: $BACKEND_DIR/target/custom-jre ($(du -sh target/custom-jre | cut -f1))"

# 3. Optional jpackage App Image bundling
if command -v jpackage &> /dev/null; then
  echo "[3/3] Preparing jpackage distribution..."
  rm -rf target/jar-staging target/jpackage-dist
  mkdir -p target/jar-staging
  cp target/messenger-backend-1.0.0.jar target/jar-staging/

  # Run jpackage in app-image mode
  jpackage \
    --type app-image \
    --name lymora-backend \
    --input target/jar-staging \
    --main-jar messenger-backend-1.0.0.jar \
    --runtime-image target/custom-jre \
    --dest target/jpackage-dist || echo "Note: jpackage requires OS desktop tools; custom-jre is ready for electron-builder bundling."
fi

echo "=========================================="
echo " Backend v1.0.0 Packaging Complete!       "
echo " JAR: target/messenger-backend-1.0.0.jar   "
echo " JRE: target/custom-jre                   "
echo "=========================================="
