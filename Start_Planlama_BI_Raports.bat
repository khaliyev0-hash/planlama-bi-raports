@echo off
chcp 65001 >nul
title Planlama BI Raports

echo ========================================================
echo    Planlama BI Raports - Basladilir...
echo ========================================================
echo.

cd /d "%~dp0"

:: Eger frontend build yoxdursa avtomatik build et
if not exist "client\dist\index.html" (
    echo [1/2] Frontend qurulur...
    cd client
    call npm run build
    cd ..
)

:: 4000 portunda kohne proses varsa dayandir
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":4000 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

echo [2/2] Server ise salinir: http://localhost:4000
echo Brauzer avtomatik acilacaq...
echo (Baglamaq ucun bu pencereyi baglaya bilersiniz)
echo.

:: 2 saniye sonra brauzerde ac
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:4000"

:: Node.js serveri baslat (API + Frontend birlikde 4000 portunda, 8GB heap limiti ile)
cd server
node --max-old-space-size=8192 index.js

pause
