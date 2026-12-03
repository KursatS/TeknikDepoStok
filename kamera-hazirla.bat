@echo off
chcp 65001 >nul
title TeknikDepo - Kamera hazirlama
cd /d "%~dp0"
echo 1/2  Goruntu tanima paketi kuruluyor (bir kez, internet gerekir)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo Paket kurulamadi. Internet baglantisini kontrol edin.
  pause
  exit /b 1
)
echo.
echo 2/2  Katalog fotograflari taraniyor (bir kez, bilgisayara gore 30-90 dk surebilir).
echo      Yarida kapatirsaniz tekrar calistirdiginizda kaldigi yerden devam eder.
node --no-warnings tools\build-index.js
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
echo Tamam. TeknikDepo sunucusunu kapatip baslat.bat ile yeniden acin.
pause
