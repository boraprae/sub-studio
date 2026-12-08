@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Building Sub Studio for first run...
  call npm run build
)
echo Starting Sub Studio at http://127.0.0.1:4321 ...
start "" "http://127.0.0.1:4321"
call npm start
pause
