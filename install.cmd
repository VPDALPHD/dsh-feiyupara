@echo off
setlocal
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
node.exe "%~dp0install.cjs" install
if errorlevel 1 (
  pause
  exit /b 1
)
echo Installed. You can now start DeepSeek Harness.
pause
