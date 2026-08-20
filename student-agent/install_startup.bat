@echo off
title Nexus Lab Startup Installer
echo Configuring Nexus Lab Agent for automatic startup...

:: Get the directory of this script
cd /d "%~dp0"

set "TARGET_VBS=%~dp0run_agent.vbs"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "SHORTCUT_PATH=%STARTUP_DIR%\NexusLabAgent.lnk"

:: Check if the VBS file exists in the folder
if not exist "%TARGET_VBS%" (
    echo [ERROR] run_agent.vbs not found in this directory!
    echo Please make sure run_agent.vbs and this installer are in the same folder as your agent files.
    pause
    exit /b
)

:: Create a shortcut in the Startup folder using PowerShell
powershell -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%SHORTCUT_PATH%'); $s.TargetPath = '%TARGET_VBS%'; $s.WorkingDirectory = '%~dp0'; $s.Save()"

if %errorlevel% equ 0 (
    echo [SUCCESS] Agent successfully added to Windows Startup!
    echo It will now run silently in the background on the next system boot.
) else (
    echo [ERROR] Failed to add the agent to startup. Try running this script as Administrator.
)

pause