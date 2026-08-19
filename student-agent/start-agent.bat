@echo off
title Nexus Lab Student PC Agent
echo Starting Nexus Lab Agent...
cd /d "%~dp0"
if not exist node_modules (
    echo Installing required agent dependencies...
    npm install
)
node agent.js
pause
