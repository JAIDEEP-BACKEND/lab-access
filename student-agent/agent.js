const io = require('socket.io-client');
const { exec } = require('child_process');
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

socket.on('connect', () => {
  console.log(`[Student Agent] Connected to Admin Server! Socket ID: ${socket.id}`);
  
  // Register agent with server
  socket.emit('agent_register', {
    ipAddress: localIp,
    hostname: hostname,
    name: pcDisplayName,
    os: os.type() + ' ' + os.release(),
    arch: os.arch()
  });

  // Start periodic heartbeats
  sendHeartbeat();
});

function sendHeartbeat() {
  const totalMem = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  const freeMem = Math.round(os.freemem() / (1024 * 1024 * 1024));
  
  socket.emit('agent_heartbeat', {
    ipAddress: localIp,
    hostname: hostname,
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

// Handle Actions from Admin Server
socket.on('remote_command', (data) => {
  console.log('[Student Agent] Received remote command:', data);
  const { action, url } = data;

  if (action === 'shutdown') {
    console.log('[Student Agent] Executing SHUTDOWN command...');
    if (os.platform() === 'win32') {
      exec('shutdown /s /t 0');
    } else {
      exec('sudo shutdown -h now');
    }
  } else if (action === 'reboot') {
    console.log('[Student Agent] Executing REBOOT command...');
    if (os.platform() === 'win32') {
      exec('shutdown /r /t 0');
    } else {
      exec('sudo reboot');
    }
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

// Remote Desktop Capture Handling
socket.on('start_screen_stream', () => {
  console.log('[Student Agent] Remote desktop streaming requested.');
  if (screenStreamInterval) clearInterval(screenStreamInterval);
  
  try {
    const screenshot = require('screenshot-desktop');
    screenStreamInterval = setInterval(async () => {
      try {
        const imgBuffer = await screenshot({ format: 'jpg' });
        socket.emit('screen_frame', imgBuffer);
      } catch (err) {
        // Silently handle frame capture errors
      }
    }, 150);
  } catch (e) {
    console.error('screenshot-desktop dependency missing or failed to initialize.');
  }
});

socket.on('stop_screen_stream', () => {
  console.log('[Student Agent] Stopping remote desktop stream.');
  if (screenStreamInterval) {
    clearInterval(screenStreamInterval);
    screenStreamInterval = null;
  }
});

socket.on('disconnect', () => {
  console.log('[Student Agent] Disconnected from Admin Server. Reconnecting...');
});
