@echo off
REM ==========================================
REM  Packaging Lymora LAN Spring Boot Backend (Windows)
REM ==========================================

setlocal enabledelayedexpansion

cd /d "%~dp0..\backend"

echo [1/3] Building Spring Boot 1.0.0 JAR via Maven...
call mvn clean package -DskipTests
if %errorlevel% neq 0 (
    echo Maven build failed!
    exit /b %errorlevel%
)

echo [2/3] Generating minimal runtime JRE via jlink...
if exist target\custom-jre rmdir /s /q target\custom-jre

jlink --no-header-files ^
      --no-man-pages ^
      --compress=2 ^
      --add-modules java.base,java.logging,java.naming,java.desktop,java.management,java.security.jgss,java.instrument,java.sql,jdk.unsupported ^
      --output target\custom-jre

if %errorlevel% neq 0 (
    echo jlink execution failed!
    exit /b %errorlevel%
)

echo [3/3] Bundled JRE and JAR ready for Electron packaging.
echo Backend JAR: backend\target\messenger-backend-1.0.0.jar
echo Custom JRE:  backend\target\custom-jre
pause
