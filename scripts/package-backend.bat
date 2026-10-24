@echo off
setlocal
cd /d "%~dp0.."
node scripts\build-backend.cjs
if errorlevel 1 exit /b 1
node scripts\stage-backend.cjs
if errorlevel 1 exit /b 1
