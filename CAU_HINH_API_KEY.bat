@echo off
setlocal DisableDelayedExpansion
powershell.exe -NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0scripts\configure_keys.ps1"
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)
exit /b 0
