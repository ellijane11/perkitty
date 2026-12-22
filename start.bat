@echo off
title Perkitty
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is needed. Get it from https://nodejs.org and run this again. & pause & exit /b 1)
echo Checking the lists for student offers...
node build.js || (pause & exit /b 1)
start "" "%~dp0dist\index.html"
