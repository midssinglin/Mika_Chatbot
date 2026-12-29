@echo off
cd /d "%~dp0"
title Mika_Chatbot
echo.
echo   This clears the Mika_Chatbot screen password. Your data is not changed.
echo.
set /p A=  Type Y then press Enter to continue: 
if /i not "%A"=="Y" exit /b
if not exist data mkdir data
type nul > data\reset-lock
echo.
echo   Done. Reload the Mika_Chatbot page in your browser.
echo.
pause
