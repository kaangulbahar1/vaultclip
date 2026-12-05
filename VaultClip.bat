@echo off
title VaultClip
cd /d "%~dp0app"

if not exist "node_modules" (
  echo [VaultClip] Ilk kurulum yapiliyor, lutfen bekleyin...
  call npm install
)

if not exist "dist-electron\electron\main.js" (
  echo [VaultClip] Derleniyor...
  call npm run build
)

echo [VaultClip] Baslatiliyor...
start "" cmd /c "npx electron ."
