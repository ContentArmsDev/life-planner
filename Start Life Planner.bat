@echo off
title Life Planner - keep this window open
cd /d "%~dp0"
echo Starting Life Planner. Keep this window open while you use the site.
call npm install --no-audit --no-fund
if errorlevel 1 goto problem
call npm run dev -- --open --strictPort
if errorlevel 1 goto problem
exit /b
:problem
echo.
echo Life Planner stopped. If it says the port is in use, the site is already running at http://localhost:5173/
pause
