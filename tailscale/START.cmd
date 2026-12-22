@echo off
setlocal
cd /d "%~dp0"
title Pocket MCP - Tailscale
where node.exe >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org/ & pause & exit /b 1)
echo Pocket MCP - Tailscale Funnel
echo This starts a public HTTPS endpoint protected by a private Bearer token.
echo Every PowerShell command needs your approval in this window.
choice /M "Enable HTTPS access until this window closes"
if errorlevel 2 exit /b
node.exe server.mjs --share
pause
