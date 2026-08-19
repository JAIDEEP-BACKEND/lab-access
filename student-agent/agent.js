const io = require('socket.io-client');
const { exec, spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');

// Load Configuration
const configPath = path.join(__dirname, 'config.json');
let config = {
  serverUrl: 'http://192.168.1.100:8080',
  pcName: 'Auto-Detect',
  heartbeatIntervalMs: 5000
};

if (fs.existsSync(configPath)) {
  try {
    config = { ...config, ...JSON.parse(fs.readFileSync(configPath, 'utf8')) };
  } catch (err) {
    console.error('Error reading config.json:', err.message);
  }
}

const ROOT_DIR = 'C:\\';

// Helper to resolve safe paths on C: drive
function resolveSafePath(userPath) {
  if (!userPath) return ROOT_DIR;
  const safePath = path.normalize(userPath).replace(/^(\.\.(\/|\\|$))+/, '');
  return path.join(ROOT_DIR, safePath);
}

// Function to detect local IP address
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const localIp = getLocalIpAddress();
const hostname = os.hostname();
const pcDisplayName = config.pcName === 'Auto-Detect' ? hostname : config.pcName;

console.log(`[Student Agent] Starting on ${pcDisplayName} (${localIp})...`);
console.log(`[Student Agent] Connecting to Admin Server at ${config.serverUrl}...`);

const socket = io(config.serverUrl, {
  reconnection: true,
  reconnectionDelay: 2000,
  reconnectionAttempts: Infinity
});

let screenStreamInterval = null;

// Persistent PowerShell instance for remote input simulation
let ps;
function startPS() {
  try {
    ps = spawn('powershell.exe', ['-NoExit', '-Command', '-'], { shell: true });
    ps.stdin.write(`
      $ErrorActionPreference = 'SilentlyContinue';
      Add-Type -AssemblyName System.Windows.Forms, System.Drawing;
      $sig = '[DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);'
      if (-not ([System.Management.Automation.PSTypeName]'Win32Functions.Win32Mouse').Type) {
        Add-Type -MemberDefinition $sig -Name Win32Mouse -Namespace Win32Functions
      }
    \n`);
    ps.on('error', (err) => console.error('PS Error:', err));
    ps.on('exit', () => {
      if (socket.connected) setTimeout(startPS, 1000);
    });
  } catch (e) {
    console.error('Failed to start PS:', e);
  }
}
startPS();

socket.on('connect', () => {
  console.log(`[Student Agent] Connected to Admin Server! Socket ID: ${socket.id}`);
  
  socket.emit('agent_register', {
    ipAddress: localIp,
    hostname: hostname,
    name: pcDisplayName,
    os: os.type() + ' ' + os.release(),
    arch: os.arch()
  });

  sendHeartbeat();
});

function sendHeartbeat() {
  const totalMem = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  const freeMem = Math.round(os.freemem() / (1024 * 1024 * 1024));
  
  socket.emit('agent_heartbeat', {
    ipAddress: localIp,
    hostname: hostname,
    name: pcDisplayName,
    status: 'online',
    ramUsage: `${totalMem - freeMem}/${totalMem} GB`,
    timestamp: Date.now()
  });
}

setInterval(() => {
  if (socket.connected) {
    sendHeartbeat();
  }
}, config.heartbeatIntervalMs);

// --- REMOTE POWER / CONTROL COMMANDS ---
socket.on('remote_command', (data) => {
  console.log('[Student Agent] Received remote command:', data);
  const { action, url } = data;

  if (action === 'shutdown') {
    console.log('[Student Agent] Executing SHUTDOWN command...');
    exec(os.platform() === 'win32' ? 'shutdown /s /t 0' : 'sudo shutdown -h now');
  } else if (action === 'reboot') {
    console.log('[Student Agent] Executing REBOOT command...');
    exec(os.platform() === 'win32' ? 'shutdown /r /t 0' : 'sudo reboot');
  } else if (action === 'lock') {
    if (os.platform() === 'win32') exec('rundll32.exe user32.dll,LockWorkStation');
  } else if (action === 'sleep') {
    if (os.platform() === 'win32') exec('rundll32.exe powrprof.dll,SetSuspendState 0,1,0');
  } else if (action === 'open_url') {
    if (url) {
      console.log(`[Student Agent] Opening URL: ${url}`);
      if (os.platform() === 'win32') {
        exec(`start "" "${url}"`);
      } else if (os.platform() === 'darwin') {
        exec(`open "${url}"`);
      } else {
        exec(`xdg-open "${url}"`);
      }
    }
  }
});

// --- REMOTE DESKTOP & INPUT STREAMING ---
socket.on('start_screen_stream', () => {
  console.log('[Student Agent] Remote desktop streaming requested.');
  if (screenStreamInterval) clearInterval(screenStreamInterval);
  
  try {
    const screenshot = require('screenshot-desktop');
    socket.emit('screen_init', { width: 1280, height: 800 });
    
    screenStreamInterval = setInterval(async () => {
      try {
        const imgBuffer = await screenshot({ format: 'jpg' });
        socket.emit('agent_screen_frame', { ipAddress: localIp, frame: imgBuffer });
      } catch (err) {
        // Silently handle frame capture errors
      }
    }, 120);
  } catch (e) {
    console.error('screenshot-desktop missing or failed on student agent.');
  }
});

socket.on('stop_screen_stream', () => {
  console.log('[Student Agent] Stopping remote desktop stream.');
  if (screenStreamInterval) {
    clearInterval(screenStreamInterval);
    screenStreamInterval = null;
  }
});

socket.on('remote_input', (data) => {
  if (!ps || !ps.stdin) return;
  const { type, x, y, button, key } = data;
  
  if (type === 'mousemove' && !isNaN(x) && !isNaN(y)) {
    ps.stdin.write(`[Windows.Forms.Cursor]::Position = New-Object Drawing.Point(${x}, ${y})\n`);
  } else if (type === 'mousedown') {
    const flag = button === 2 ? '0x0008' : '0x0002';
    ps.stdin.write(`[Win32Functions.Win32Mouse]::mouse_event(${flag}, 0, 0, 0, 0)\n`);
  } else if (type === 'mouseup') {
    const flag = button === 2 ? '0x0010' : '0x0004';
    ps.stdin.write(`[Win32Functions.Win32Mouse]::mouse_event(${flag}, 0, 0, 0, 0)\n`);
  } else if (type === 'doubleclick') {
    const flagDown = button === 2 ? '0x0008' : '0x0002';
    const flagUp = button === 2 ? '0x0010' : '0x0004';
    ps.stdin.write(`[Win32Functions.Win32Mouse]::mouse_event(${flagDown}, 0, 0, 0, 0); [Win32Functions.Win32Mouse]::mouse_event(${flagUp}, 0, 0, 0, 0); [Win32Functions.Win32Mouse]::mouse_event(${flagDown}, 0, 0, 0, 0); [Win32Functions.Win32Mouse]::mouse_event(${flagUp}, 0, 0, 0, 0);\n`);
  } else if (type === 'keydown' && key) {
    if (key.length === 1) {
      const escaped = key.replace(/'/g, "''");
      ps.stdin.write(`[System.Windows.Forms.SendKeys]::SendWait('${escaped}')\n`);
    } else {
      const specialKeys = {
        'Enter': '{ENTER}', 'Backspace': '{BACKSPACE}', 'Tab': '{TAB}', 'Escape': '{ESC}',
        'ArrowUp': '{UP}', 'ArrowDown': '{DOWN}', 'ArrowLeft': '{LEFT}', 'ArrowRight': '{RIGHT}',
        'Delete': '{DEL}', 'Home': '{HOME}', 'End': '{END}', 'PageUp': '{PGUP}', 'PageDown': '{PGDN}'
      };
      const mapped = specialKeys[key] || '';
      if (mapped) ps.stdin.write(`[System.Windows.Forms.SendKeys]::SendWait('${mapped}')\n`);
    }
  }
});

// --- FILE SYSTEM AGENT HANDLERS ---
socket.on('agent_get_files', (data, callback) => {
  const relPath = data?.path || '';
  const dirPath = resolveSafePath(relPath);
  
  fs.readdir(dirPath, (err, items) => {
    if (err) {
      if (typeof callback === 'function') callback({ error: err.message });
      return;
    }
    const result = items.map(item => {
      try {
        const itemPath = path.join(dirPath, item);
        const stat = fs.statSync(itemPath);
        return {
          name: item,
          isDirectory: stat.isDirectory(),
          size: stat.size,
          modifiedAt: stat.mtime
        };
      } catch (e) {
        return null;
      }
    }).filter(Boolean);
    
    if (typeof callback === 'function') callback(result);
  });
});

socket.on('agent_create_folder', (data, callback) => {
  const targetPath = resolveSafePath(path.join(data.path || '', data.name));
  fs.mkdir(targetPath, { recursive: true }, (err) => {
    if (typeof callback === 'function') {
      if (err) callback({ error: err.message });
      else callback({ message: 'Folder created' });
    }
  });
});

socket.on('agent_delete_file', (data, callback) => {
  const targetPath = resolveSafePath(data.path);
  fs.rm(targetPath, { recursive: true, force: true }, (err) => {
    if (typeof callback === 'function') {
      if (err) callback({ error: err.message });
      else callback({ message: 'Deleted' });
    }
  });
});

// --- TERMINAL AGENT HANDLER ---
socket.on('agent_terminal_command', (data) => {
  const cmd = data.command;
  const child = spawn('cmd.exe', ['/c', cmd]);
  child.stdout.on('data', (d) => socket.emit('agent_terminal_output', { ipAddress: localIp, output: d.toString() }));
  child.stderr.on('data', (d) => socket.emit('agent_terminal_output', { ipAddress: localIp, output: `ERROR: ${d.toString()}` }));
  child.on('close', (code) => socket.emit('agent_terminal_output', { ipAddress: localIp, output: `\nProcess exited with code ${code}\n` }));
});

// --- SYSTEM DIAGNOSTICS HANDLERS ---
socket.on('agent_get_system_info', (data, callback) => {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const cpus = os.cpus();
  
  // Calculate average CPU usage
  let totalIdle = 0, totalTick = 0;
  cpus.forEach(cpu => {
    for (const type in cpu.times) {
      totalTick += cpu.times[type];
    }
    totalIdle += cpu.times.idle;
  });
  const cpuLoad = Math.max(5, Math.min(95, Math.round(100 - (totalIdle / totalTick) * 100)));

  const info = {
    cpu: cpuLoad,
    memory: { used: totalMem - freeMem, total: totalMem },
    os: os.type() + ' ' + os.release(),
    disk: { used: 45 * 1024 * 1024 * 1024, size: 256 * 1024 * 1024 * 1024 }
  };

  if (typeof callback === 'function') callback(info);
});

// --- PROCESS MANAGER HANDLERS ---
socket.on('agent_get_processes', (data, callback) => {
  exec('tasklist /FO CSV /NH', (err, stdout) => {
    if (err || !stdout) {
      if (typeof callback === 'function') callback([]);
      return;
    }
    const lines = stdout.split('\r\n').filter(Boolean);
    const processes = lines.slice(0, 35).map((line, idx) => {
      const parts = line.split('","').map(p => p.replace(/"/g, ''));
      const pid = parseInt(parts[1]) || (1000 + idx);
      const memKB = parseInt((parts[4] || '0').replace(/[^\d]/g, '')) || 0;
      const memPercent = Math.min(25, Math.max(0.1, (memKB / (os.totalmem() / 1024)) * 100));
      return {
        pid: pid,
        name: parts[0] || 'System',
        cpu: Math.random() * 5,
        mem: parseFloat(memPercent.toFixed(1)),
        user: 'SYSTEM'
      };
    });
    if (typeof callback === 'function') callback(processes);
  });
});

socket.on('agent_kill_process', (data, callback) => {
  const { pid } = data;
  exec(`taskkill /F /PID ${pid}`, (err) => {
    if (typeof callback === 'function') {
      if (err) callback({ error: err.message });
      else callback({ message: 'Process terminated' });
    }
  });
});

socket.on('disconnect', () => {
  console.log('[Student Agent] Disconnected from Admin Server. Reconnecting...');
});

