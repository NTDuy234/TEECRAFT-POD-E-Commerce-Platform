@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ==================================================
echo   TEECRAFT POD PLATFORM - WINDOWS 1-CLICK LAUNCHER
echo ==================================================
echo.

echo [1/4] Kiem tra Docker Desktop...
docker info >nul 2>&1
if errorlevel 1 (
    echo [LOI] Docker Desktop chua duoc mo!
    echo Vui long mo Docker Desktop truoc, doi bieu tuong mau xanh roi chay lai file nay.
    pause
    exit /b 1
)

echo [2/4] Khoi dong Docker infrastructure (PostgreSQL, Redis, MinIO, Mailpit)...
docker compose up -d
if errorlevel 1 (
    echo [LOI] Khong the khoi dong Docker Compose.
    pause
    exit /b 1
)

echo [3/4] Khoi dong 3 dich vu Node/Vite (4010, 4000, 5173)...
start "TeeCraft Mock Partners (4010)" /min /D "%~dp0teecraft-mock-partners" cmd /k "npm run dev"
start "TeeCraft Backend API (4000)" /min /D "%~dp0teecraft-api" cmd /k "npm run dev"
start "TeeCraft Web Frontend (5173)" /min /D "%~dp0teecraft-web-app" cmd /k "npm run dev"

echo [4/4] Dang cho Web khoi dong (5 giay)...
timeout /t 5 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ==================================================
echo   HE THONG DA SAN SANG!
echo   - Web TeeCraft:    http://localhost:5173
echo   - Hop thu Mailpit: http://localhost:8025
echo   - Backend API:     http://localhost:4000/health
echo   - Mock Partners:   http://localhost:4010/health
echo.
echo   Tai khoan mau (Mat khau chung: teecraft123):
echo   - Khach hang: minhanh@example.com
echo   - Designer:   linh.nguyen@studio.vn
echo   - Reviewer:   reviewer@teecraft.vn
echo   - Ops:        ops@teecraft.vn
echo   - Admin:      admin@teecraft.vn
echo ==================================================
echo.
echo KHONG TAT CUA SO NAY KHI DANG DUNG WEB.
echo Khi nao dung xong, hay bam phim bat ky tai day de TAT SACH tat ca server va Docker...
pause >nul

echo.
echo Dang tat cac dich vu TeeCraft...
taskkill /FI "WINDOWTITLE eq TeeCraft*" /T /F >nul 2>&1
docker compose down
echo Da tat xong!
timeout /t 2 /nobreak >nul
