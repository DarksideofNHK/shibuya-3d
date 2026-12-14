@echo off
cd /d "%~dp0"
start "" http://localhost:8733/web/openworld/
node serve.mjs 8733
pause
