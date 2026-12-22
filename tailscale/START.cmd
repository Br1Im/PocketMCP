@echo off
setlocal
cd /d "%~dp0"
title Pocket MCP - Tailscale
where node.exe >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org/ & pause & exit /b 1)
node.exe server.mjs --panel
if errorlevel 1 pause
