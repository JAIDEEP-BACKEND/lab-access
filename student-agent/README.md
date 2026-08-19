# Nexus Lab Student PC Agent

This directory contains the lightweight software agent designed to operate student PCs in the 1-to-Many Nexus Lab Management System.

## How to Install & Operate on Student PCs

1. **Copy this `student-agent` folder** to each student PC (e.g., to `C:\nexus-agent`).
2. **Configure the Admin Server IP**:
   - Open `config.json` in a text editor.
   - Set `"serverUrl"` to your Admin PC's IP and port, e.g. `"http://192.168.1.100:8080"`.
3. **Launch the Agent**:
   - Double click `start-agent.bat` (or run `npm install && npm start` in command prompt).
4. **Auto-Start on Windows Boot (Optional)**:
   - Press `Win + R`, type `shell:startup`, and press Enter.
   - Copy a shortcut of `start-agent.bat` into the Startup folder so the agent automatically connects whenever the student PC turns on.

## Features Operated by the Agent
- **Heartbeat & Status**: Automatically reports IP address, hostname, and online status to Admin PC.
- **Mass / Individual Remote Commands**:
  - Mass & Single Shutdown
  - Mass & Single Reboot
  - Mass & Single Launch Webpage
  - Live Remote Desktop Streaming & Screen Monitoring
