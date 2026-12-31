@echo off
chcp 65001 >nul
cd /d "%~dp0"
title TeknikDepo - buluta yukleme
where node >nul 2>nul || (echo Node.js bulunamadi: https://nodejs.org & pause & exit /b 1)
if not exist firebase-anahtar.json if not exist firebase\firebase-anahtar.json (echo firebase-anahtar.json bu klasorde yok. README dosyasindaki "Bulut surumu" bolumune bakin. & pause & exit /b 1)
echo Gerekli paketler kuruluyor...
call npm install --no-package-lock --no-audit --no-fund || (pause & exit /b 1)
call npx --yes firebase-tools@16 login || (pause & exit /b 1)
node --no-warnings bulut\yukle.js %*
pause
