@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 goto nopython

python dev-server.py 8123
pause
exit /b 0

:nopython
echo Python 3 not found. Please install Python 3 and add it to PATH.
pause
exit /b 1
