@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Telefon ve diger bilgisayarlarda kamera icin HTTPS sertifikasi olusturuluyor...
node tools\sertifika.js
echo.
echo Bilgisayarin IP adresi degisirse bu dosyayi tekrar calistirin.
pause
