@echo off
setlocal
cd /d "%~dp0"
node.exe server.mjs --copy
pause
