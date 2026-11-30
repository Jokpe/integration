@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found - opening the offline browser-only version.
  echo Install Node.js from nodejs.org for the shared online version.
  start "" "%~dp0index.html"
  pause
  exit /b
)
echo Starting JEKPE server...
start "JEKPE server" /min node server.js
:wait
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:3000/healthz' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  timeout /t 1 >nul
  goto wait
)
start "" http://localhost:3000
echo JEKPE is open at http://localhost:3000
echo Close the "JEKPE server" window to stop the server.
pause
