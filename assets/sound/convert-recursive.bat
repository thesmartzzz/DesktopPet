@echo off
setlocal
cd /d "%~dp0"

set PYTHONIOENCODING=utf-8
chcp 65001 >nul

set "SCRIPT_DIR=%~dp0"
set "INPUT_DIR=%CD%"
set "OUTPUT_DIR=%CD%\converted"

if not "%~1"=="" if exist "%~1\" (
    set "INPUT_DIR=%~f1"
    set "OUTPUT_DIR=%~f1\converted"
)

python "%SCRIPT_DIR%mp3_to_ogg.py" -d "%INPUT_DIR%" -o "%OUTPUT_DIR%" -r --flatten %2 %3 %4 %5 %6 %7 %8 %9
set EXITCODE=%ERRORLEVEL%

echo.
pause
endlocal ^& exit /b %EXITCODE%
