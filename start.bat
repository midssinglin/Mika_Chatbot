@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Mika_Chatbot
where node >nul 2>nul || (echo. & echo   Node.js not found. Please install the LTS version from https://nodejs.org then run this again. & echo. & pause & exit /b 1)
node server.js --detach
if errorlevel 1 (pause) else (timeout /t 4 >nul)
