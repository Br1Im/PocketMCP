@echo off
cd /d "%~dp0"
if not exist dist mkdir dist
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /resource:docs\anime.png,anime.png /optimize+ /out:dist\PocketMCP.exe /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll src\*.cs
exit /b %errorlevel%

