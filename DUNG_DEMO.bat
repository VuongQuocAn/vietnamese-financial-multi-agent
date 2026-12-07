@echo off
setlocal DisableDelayedExpansion
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\docker_demo.ps1" -Stop
if errorlevel 1 (
  pause
  exit /b 1
)
