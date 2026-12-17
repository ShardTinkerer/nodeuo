@echo off
REM Compatibility entry point that also clears an inherited debug flag.

setlocal
set "UO_BRIDGE_DEBUG=0"
cd /d "%~dp0..\..\"

set "BRIDGE_TARGET=%~1"
if not "%BRIDGE_TARGET%"=="" (
  set "UO_BRIDGE_DEFAULT=%BRIDGE_TARGET%"
  set "UO_BRIDGE_ALLOW=%BRIDGE_TARGET%"
  echo [bridge] locked to target: %BRIDGE_TARGET%
)

echo [bridge] starting WS-TCP proxy on ws://127.0.0.1:2595/bridge  (debug=off)
echo [bridge] press Ctrl+C to stop.
echo.
call pnpm --filter @uo/bridge start
endlocal
