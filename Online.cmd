@echo off
cd /d "%~dp0"
echo Pocket MCP - optional public HTTPS endpoint
echo Each PowerShell request requires confirmation on this PC.
echo Never share the token. Use Ctrl+C to stop.
if not exist "%ProgramFiles%\nodejs\node.exe" (echo Install Node.js LTS from https://nodejs.org/ & pause & exit /b 1)
if not exist "%ProgramFiles%\Tailscale\tailscale.exe" (echo Install Tailscale from https://tailscale.com/download/windows & pause & exit /b 1)
choice /M "Start Tailscale Funnel on HTTPS port 8443"
if errorlevel 2 exit /b
"%ProgramFiles%\nodejs\node.exe" bridge.mjs --funnel
pause

