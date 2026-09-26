@REM ----------------------------------------------------------------------------
@REM Maven Wrapper Executable for Windows
@REM ----------------------------------------------------------------------------
@echo off
setlocal
mvn %*
if ERRORLEVEL 1 goto error
goto end
:error
exit /B 1
:end
exit /B 0
