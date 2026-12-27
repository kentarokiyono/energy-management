// Muse GPU Agent for Windows
// Lets Muse (over your private Tailscale network only) ask this PC to open a
// page in Chrome/Edge with the real GPU and return screenshots + fps.
// No npm dependencies. Requires Node.js 18+ (built-in fetch + WebSocket).
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const PORT = parseInt(process.env.PORT || '10086', 10);
// Append each log line ourselves (open/write/close) instead of bat
// redirection '>> agent.log', which holds the file open and makes every
// extra start-agent.bat loop fail with a sharing-violation loop.
const _log = console.log.bind(console);
console.log = (...a) => { _log(...a); try { fs.appendFileSync(path.join(__dirname, 'agent.log'), a.join(' ') + '\n'); } catch (e) {} };
const AGENT_VERSION = 57;
// Auto-update source: a fixed raw file in the user's own GitHub repo.
// Only this exact URL is ever fetched; the update endpoint takes no URL
// or code from the caller, it just triggers a check.
const DEFAULT_UPDATE_URL =
  'https://raw.githubusercontent.com/kentarokiyono/energy-management/main/tools/muse-gpu-agent/agent.js';
// Updates must carry a valid Ed25519 signature (agent.js.sig beside the
// update file) from this key, so write access to the repo alone is not
// enough to push code onto the PC.
const UPDATE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEARFZY4D+7jG5U6HpjPHr9QhTGonBBbnhUrQrYcfXmYUI=
-----END PUBLIC KEY-----`;
const ALLOWED_HOSTS = new Set(['kentarokiyono.github.io', 'localhost', '127.0.0.1']);
let busy = false;
let longRun = null;
let currentBrowserProc = null;
let currentCdp = null;
const streamClients = new Set();
let screencastOn = false;
let lastProgressAt = Date.now();
let abortRequested = false;
function progress() { lastProgressAt = Date.now(); }

// Self-healing: keep start-agent.bat as a watchdog loop that relaunches
// the agent whenever it exits, and keep the Windows Startup shortcut
// pointing at this folder, so no manual install/start is ever needed.
function ensureWatchdogFiles() {
  if (process.platform !== 'win32') return;
  try {
    const dir = __dirname;
    const bat = [
      '@echo off',
      'cd /d "%~dp0"',
      'set AGENT_SUPERVISED=1',
      ':loop',
      '"C:\\Program Files\\nodejs\\node.exe" agent.js',
      'if %errorlevel%==2 exit',
      'timeout /t 3 /nobreak >nul',
      'goto loop',
      '',
    ].join('\r\n');
    const batPath = path.join(dir, 'start-agent.bat');
    let current = '';
    try { current = fs.readFileSync(batPath, 'utf8'); } catch (e) {}
    if (current !== bat) fs.writeFileSync(batPath, bat);
    const ps = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut(" +
      "[Environment]::GetFolderPath('Startup')+'\\Muse GPU Agent.lnk');" +
      "$s.TargetPath='" + batPath.replace(/'/g, "''") + "';" +
      "$s.WorkingDirectory='" + dir.replace(/'/g, "''") + "';" +
      "$s.WindowStyle=7;$s.Save()";
    execFileSync('powershell', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps],
      { timeout: 15000 });
  } catch (e) {
    console.log('watchdog setup failed: ' + e.message);
  }
}

// Only driving/menu keys may be sent. No arbitrary keyboard input.
const KEYMAP = {
  w: { key: 'w', code: 'KeyW', vk: 87 },
  a: { key: 'a', code: 'KeyA', vk: 65 },
  s: { key: 's', code: 'KeyS', vk: 83 },
  d: { key: 'd', code: 'KeyD', vk: 68 },
  r: { key: 'r', code: 'KeyR', vk: 82 },
  q: { key: 'q', code: 'KeyQ', vk: 81 },
  e: { key: 'e', code: 'KeyE', vk: 69 },
  space: { key: ' ', code: 'Space', vk: 32 },
  enter: { key: 'Enter', code: 'Enter', vk: 13 },
  escape: { key: 'Escape', code: 'Escape', vk: 27 },
  arrowup: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  arrowdown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  arrowright: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
};

function tailscaleIP() {
  const candidates = [
    'C:\\Program Files\\Tailscale\\tailscale.exe',
    'C:\\Program Files (x86)\\Tailscale\\tailscale.exe',
    'tailscale',
  ];
  for (const exe of candidates) {
    try {
      const out = execFileSync(exe, ['ip', '-4'], { timeout: 5000 }).toString().trim().split(/\s+/)[0];
      if (/^100\./.test(out)) return out;
    } catch (e) { /* try next */ }
  }
  return null;
}

function browserExe() {
  if (process.env.BROWSER_EXE && fs.existsSync(process.env.BROWSER_EXE)) return process.env.BROWSER_EXE;
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(pf, 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(pf86, 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(local, 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(pf86, 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(pf, 'Microsoft\\Edge\\Application\\msedge.exe'),
  ];
  return candidates.find(p => fs.existsSync(p)) || null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitForCDP(port, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return await r.json();
    } catch (e) { /* not up yet */ }
    await sleep(400);
  }
  throw new Error('browser DevTools port did not come up');
}

function cdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const client = {
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const mid = ++id;
          const timer = setTimeout(() => {
            pending.delete(mid);
            rej(new Error('CDP timeout: ' + method));
          }, 20000);
          pending.set(mid, { res: v => { clearTimeout(timer); res(v); },
            rej: e => { clearTimeout(timer); rej(e); } });
          ws.send(JSON.stringify({ id: mid, method, params }));
        });
      },
      close() { try { ws.close(); } catch (e) {} },
      onEvent: null,
    };
    ws.onopen = () => resolve(client);
    ws.onerror = e => reject(new Error('CDP websocket error'));
    ws.onclose = () => {
      for (const { rej } of pending.values()) rej(new Error('CDP closed'));
      pending.clear();
    };
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message || 'CDP error'));
        else res(msg.result);
      } else if (msg.method && client.onEvent) client.onEvent(msg);
    };
  });
}

async function capture(opts) {
  const exe = browserExe();
  if (!exe) throw new Error('Chrome/Edge not found');
  const width = Math.min(Math.max(opts.width || 1280, 640), 2560);
  const height = Math.min(Math.max(opts.height || 720, 360), 1440);
  const debugPort = 9223;
  const profile = path.join(os.tmpdir(), 'muse-gpu-agent-profile');
  const args = [
    `--remote-debugging-port=${debugPort}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    '--no-first-run',
    '--disable-extensions',
    '--enable-gpu-rasterization',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  else args.push('--no-sandbox', '--disable-dev-shm-usage');
  if (opts.headless) args.push('--headless=new');
  args.push('about:blank');

  const logFd = fs.openSync(path.join(os.tmpdir(), 'muse-gpu-agent-browser.log'), 'a');
  const proc = spawn(exe, args, { stdio: ['ignore', logFd, logFd] });
  currentBrowserProc = proc;
  try {
    await waitForCDP(debugPort, 20000);
    const newTab = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' });
    const tab = await newTab.json();
    const cdp = await cdpClient(tab.webSocketDebuggerUrl);
    currentCdp = cdp;
    screencastOn = false;
    for (const c of streamClients) { try { c.end(); } catch (e) {} }
    streamClients.clear();
    try {
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: false,
      });
      if (opts.virtualPad) {
        // Virtual steering wheel: the simulator polls navigator.getGamepads()
        // and reads steer from axis 0, pedals from mapped axes. We present a
        // fake pad whose axes are driven by window.__vpadTarget, smoothed in
        // the page at display rate so motion stays smooth between commands.
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `(() => {
            try {
              localStorage.setItem('bwsc_wheelmap', JSON.stringify({
                steer: { axis: 0, inv: false },
                accel: { axis: 1, min: -1, max: 1 },
                brake: { axis: 2, min: -1, max: 1 },
              }));
            } catch (e) {}
            const cur = { steer: 0, throttle: 0, brake: 0, regen: false };
            const tgt = { steer: 0, throttle: 0, brake: 0, regen: false, rampSec: 0.5 };
            window.__vpadTarget = tgt;
            window.__vpadCurrent = cur;
            let last = performance.now();
            setInterval(() => {
              const now = performance.now();
              const dt = Math.min((now - last) / 1000, 0.1);
              last = now;
              const rate = dt / Math.max(tgt.rampSec || 0.5, 0.05);
              for (const k of ['steer', 'throttle', 'brake']) {
                const diff = tgt[k] - cur[k];
                const step = Math.sign(diff) * Math.min(Math.abs(diff), rate);
                cur[k] += step;
              }
              cur.regen = !!tgt.regen;
            }, 16);
            const pad = {
              id: 'Muse Virtual Wheel (Vendor: 0000 Product: 0001)',
              index: 0,
              connected: true,
              mapping: 'standard',
              timestamp: 0,
              axes: [0, -1, -1, 0],
              buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
              vibrationActuator: null,
              hapticActuators: [],
            };
            navigator.getGamepads = () => {
              pad.axes[0] = Math.max(-1, Math.min(1, cur.steer));
              pad.axes[1] = Math.max(-1, Math.min(1, cur.throttle * 2 - 1));
              pad.axes[2] = Math.max(-1, Math.min(1, cur.brake * 2 - 1));
              pad.buttons[0].pressed = !!cur.regen;
              pad.buttons[0].value = cur.regen ? 1 : 0;
              pad.timestamp = performance.now();
              return [pad];
            };
            // Autopilot: lane-keeping + speed control driving the virtual
            // wheel from the simulator's own state (View.lateral is the
            // offset from road centre, -2.4 = left lane centre in
            // Australia; View.relHeading is heading vs road direction).
            const ap = { on: false, targetKmh: 60, lane: -1.9 };
            const GHOST_FIG8 = [[0, -0.1, 2], [0, -0.3, 3], [0, -0.6, 4], [-0.1, -0.9, 5], [-0.3, -1.4, 7], [-0.4, -2, 9], [-0.6, -2.6, 9], [-1, -3.2, 10], [-1.5, -3.9, 12], [-1.9, -4.6, 13], [-2.5, -5.4, 14], [-3.3, -6, 15], [-4.2, -6.6, 16], [-5.3, -7, 17], [-6.5, -7.3, 19], [-7.8, -7.6, 20], [-9.2, -7.6, 20], [-10.6, -7.3, 21], [-12.1, -6.7, 22], [-13.3, -5.8, 22], [-14.4, -4.5, 23], [-15.2, -3, 24], [-15.7, -1.5, 25], [-15.8, 0.4, 25], [-15.5, 2.1, 26], [-14.8, 3.7, 26], [-13.7, 5.2, 27], [-12.2, 6.5, 26], [-10.7, 7.3, 24], [-9.1, 7.7, 23], [-7.5, 7.6, 23], [-5.9, 7.3, 23], [-4.5, 6.5, 23], [-3.3, 5.5, 23], [-2.3, 4.2, 24], [-1.4, 2.7, 25], [-0.6, 1.2, 26], [0.3, -0.6, 27], [1.1, -2.1, 28], [2.3, -3.7, 28], [3.8, -5, 27], [5.4, -5.9, 26], [7.1, -6.5, 27], [8.9, -6.9, 26], [10.9, -6.9, 27], [12.6, -6.6, 26], [14.3, -5.9, 25], [15.7, -4.9, 25], [16.9, -3.6, 24], [17.7, -2.1, 24], [18.1, -0.4, 24], [18.2, 1.3, 24], [17.8, 3, 25], [17.1, 4.6, 25], [15.9, 6, 26], [14.5, 7.1, 26], [12.9, 7.9, 27], [11, 8.3, 27], [9.1, 8.2, 27], [7.3, 7.7, 28], [5.6, 6.9, 28], [4, 5.6, 29], [2.7, 4.1, 29], [1.7, 2.3, 31], [0.6, 0.4, 32], [-0.6, -1.5, 33], [-2.1, -3.5, 32], [-3.3, -5.1, 30], [-4.8, -6.6, 29], [-6.6, -7.7, 29], [-8.3, -8.4, 28], [-10.4, -8.7, 28], [-12.2, -8.6, 28], [-14, -8.1, 28], [-15.7, -7.1, 28], [-17.2, -5.9, 28], [-18.3, -4.3, 28], [-19, -2.5, 28], [-19.3, -0.5, 28], [-19.2, 1.4, 28], [-18.7, 3.4, 29], [-17.6, 5.2, 29], [-16.4, 6.6, 29], [-14.6, 7.9, 29], [-13, 8.6, 29], [-11, 9, 29], [-8.9, 9, 29], [-6.9, 8.5, 29], [-4.9, 7.6, 30], [-3.5, 6.5, 30], [-2.2, 4.9, 30], [-1.2, 3.1, 30], [-0.6, 1.1, 30], [-0.3, -1.1, 28], [0, -2.9, 27], [0.7, -4.7, 26], [1.7, -6.2, 26], [2.9, -7.5, 26], [4.5, -8.5, 26], [6.2, -9, 26], [8, -9.2, 26], [9.8, -9, 26], [11.5, -8.3, 26], [13, -7.3, 27], [14.3, -5.9, 27], [15.2, -4.2, 27], [15.8, -2.4, 28], [15.9, -0.4, 28], [15.6, 1.5, 28], [14.9, 3.4, 28], [13.7, 5, 29], [12.3, 6.3, 29], [10.5, 7.3, 29], [8.6, 8, 29], [6.5, 8.1, 28], [4.8, 7.9, 27], [3.1, 7.3, 26], [1.6, 6.3, 23], [0.6, 5.1, 22], [-0.1, 3.7, 22], [-0.5, 2.2, 22], [-0.7, 0.7, 23], [-1.1, -0.9, 23], [-1.9, -2.5, 23], [-2.9, -3.7, 24], [-4.2, -4.7, 25], [-5.6, -5.8, 26], [-7.1, -6.9, 27], [-8.7, -7.8, 28], [-10.6, -8.4, 27], [-12.4, -8.6, 26], [-14.2, -8.4, 25], [-15.8, -7.8, 25], [-17.3, -6.8, 25], [-18.5, -5.6, 25]];
            const GHOST_SLALOM = [[0.2, -1.7, 40], [3.1, -1.7, 42], [6, -1.7, 43], [9, -1.6, 43], [11.9, -1.1, 44], [14.8, -0.2, 44], [17.8, 0.8, 45], [20.8, 1.8, 46], [23.9, 2.3, 46], [27.1, 2.4, 46], [30.2, 2, 46], [33.3, 1.3, 45], [36.3, 0.2, 45], [39.2, -0.7, 44], [42.2, -1.2, 44], [45.2, -1.2, 43], [48.1, -0.8, 42], [51, -0.1, 42], [53.8, 0.6, 42], [56.7, 1.2, 43], [59.6, 1.5, 42], [62.6, 1.5, 42], [65.4, 1, 41], [68.1, 0.1, 41], [70.9, -0.7, 41], [73.9, -1.3, 41], [76.5, -1.6, 41], [79.4, -1.7, 42], [82.3, -1.7, 42], [85.2, -1.3, 41], [87.9, -0.6, 41], [90.6, 0.3, 41], [93.4, 1.1, 41], [96.2, 1.6, 41], [98.9, 1.6, 40], [101.6, 1.1, 40], [104.4, 0.2, 40], [107.1, -0.5, 40], [109.8, -1, 39], [112.5, -1.2, 40], [115.3, -1.4, 40], [118.1, -1.6, 41], [120.9, -1.6, 41], [123.8, -1.7, 41]];
            const GHOST_CIRCUIT = [[-1.6, -5.3, 2], [-1.2, -5.4, 4], [-0.5, -5.8, 7], [0.6, -6.2, 10], [2, -6.9, 12], [3.6, -7.6, 15], [5.7, -8.5, 17], [8, -9.6, 20], [10.7, -10.8, 23], [13.8, -12.1, 25], [17.1, -13.6, 28], [20.8, -15.2, 30], [24.8, -17, 33], [29.1, -18.9, 35], [33.7, -20.9, 38], [38.7, -23.1, 40], [44, -25.5, 43], [49.6, -27.9, 45], [55.4, -30.5, 47], [61.6, -33.2, 49], [68, -36.1, 51], [74.6, -39, 53], [81.5, -42.1, 55], [88.7, -45.2, 57], [96, -48.5, 59], [103.6, -51.8, 61], [111.4, -55.3, 62], [119.5, -58.8, 64], [127.7, -62.4, 66], [136.1, -66.2, 67], [144.7, -70, 68], [153.5, -73.9, 70], [162.4, -77.8, 71], [171.5, -81.8, 72], [180.8, -85.9, 73], [190.1, -90.1, 74], [199.7, -94.3, 76], [209.3, -98.5, 77], [219.2, -102.9, 78], [229.1, -107.3, 79], [239.2, -111.7, 80], [249.4, -116.3, 81], [259.7, -120.8, 82], [270.2, -125.5, 83], [280.8, -130.2, 84], [291.5, -134.9, 85], [302.4, -139.7, 86], [313.3, -144.5, 87], [324.4, -149.4, 88], [335.6, -154.4, 88], [346.9, -159.4, 89], [358.3, -164.4, 90], [369.8, -169.5, 91], [381.8, -174.8, 92], [393.1, -179.9, 93], [405.3, -185.4, 94], [416.6, -190.9, 94], [428.4, -196.8, 95], [440, -203, 93], [451.1, -209, 83], [460.3, -214.3, 75], [468.4, -220.4, 73], [475.3, -227.7, 72], [481.3, -235.6, 71], [486.5, -244, 70], [490.4, -253.2, 69], [492.3, -262.2, 67], [492.3, -271.4, 66], [490.5, -280.2, 63], [487, -288.1, 61], [482, -294.7, 59], [475.8, -299.8, 57], [468.8, -303.5, 57], [461.3, -306.2, 57], [453.5, -307.7, 57], [445.5, -307.9, 58], [437.4, -307.2, 59], [429.4, -305.3, 60], [421.5, -302.4, 61], [413.7, -298.8, 62], [406, -294.6, 64], [398.9, -289.3, 65], [392.2, -283.2, 66], [385.6, -276.7, 68], [378.8, -270, 69], [372, -263.2, 71], [365, -256.2, 72], [357.9, -249, 74], [350.7, -241.6, 75], [343.5, -234, 76], [336.5, -225.9, 78], [329.2, -217.9, 79], [321.2, -210.3, 80], [312.7, -203.2, 81], [303.7, -196.3, 82], [294.4, -189.6, 83], [284.7, -183.4, 84], [274.5, -177.5, 85], [263.9, -172.2, 86], [253.1, -167.1, 87], [242, -162.3, 87], [230.3, -157.7, 88], [219, -153.7, 89], [207.1, -150.2, 90], [195, -147.2, 90], [182.8, -144.4, 91], [170.4, -141.8, 92], [157.8, -139.5, 92], [145.2, -137.3, 93], [132.6, -134.4, 93], [120.2, -130.6, 93], [107.7, -125.8, 94], [95.9, -121.1, 95], [83.6, -116.2, 95], [71.3, -111.3, 96], [58.8, -106.4, 97], [46.1, -101.7, 97], [33.5, -97.1, 94], [21.9, -92.9, 84], [11.3, -89.1, 73], [2.5, -86, 66], [-6.7, -84, 65], [-15.6, -83.7, 64], [-24.1, -84.6, 63], [-32.6, -86.8, 63], [-40.6, -90.1, 63], [-48.3, -94.4, 63], [-55, -99.9, 62], [-60.4, -106.6, 61], [-64.4, -114.1, 62], [-67.4, -122.2, 62], [-69.4, -130.6, 63], [-70.9, -139.2, 63], [-72, -148, 64], [-72.8, -156.9, 65], [-73.5, -165.9, 65], [-74.2, -174.9, 66], [-74.9, -184.1, 67], [-75.8, -193.4, 67], [-76.7, -202.7, 68], [-77.9, -212.1, 68], [-79.2, -221.6, 69], [-80.7, -231.1, 70], [-82.4, -240.9, 70], [-84.1, -250.2, 71], [-86, -259.9, 71], [-87.9, -269.6, 72], [-89.9, -279.4, 71], [-91.7, -288.4, 61], [-93.9, -296.4, 59], [-97.5, -303.6, 56], [-102.5, -309.4, 54], [-108.6, -313.5, 52], [-115.3, -315.7, 50], [-122.1, -316.1, 49], [-128.6, -314.6, 48], [-134.4, -311.4, 48], [-139.1, -306.7, 48], [-142.2, -300.8, 48], [-143.7, -294.3, 49], [-144.8, -287.4, 51], [-145.8, -280.2, 53], [-145.9, -272.7, 55], [-145.6, -264.8, 58], [-145.1, -256.7, 60], [-144.6, -248.3, 62], [-144.1, -239.6, 64], [-143.6, -230.6, 66], [-143.1, -221.3, 68], [-142.4, -211.8, 70], [-141.6, -202.1, 71], [-140.6, -192.1, 73], [-139.6, -181.8, 75], [-139, -171.3, 77], [-139.5, -160.6, 78], [-141.5, -150, 79], [-144.6, -139.4, 80], [-148.6, -129, 81], [-153.6, -118.8, 82], [-160, -109.3, 83], [-167.5, -100.6, 83], [-176.1, -92.8, 84], [-185.4, -85.8, 84], [-195.4, -79.7, 85], [-206, -74.2, 86], [-217, -69.5, 86], [-228.4, -65.7, 87], [-240.1, -62.6, 88], [-252.2, -60.6, 88], [-264.4, -59.5, 88], [-276.7, -59.3, 89], [-289, -59.8, 89], [-301.3, -60.9, 89], [-313.7, -62.2, 90], [-326.2, -63.4, 90], [-338.7, -64.5, 91], [-351.3, -65.6, 91], [-364, -66.5, 92], [-376.8, -66.9, 92], [-389.6, -66.6, 93], [-402.5, -65.9, 93], [-415.4, -64.9, 94], [-428.4, -63.5, 94], [-441.3, -61.3, 94], [-453.9, -57.8, 94], [-466.1, -53, 94], [-477.5, -46.7, 94], [-488.1, -39.2, 93], [-497.5, -30.2, 93], [-505.6, -20.1, 93], [-512.1, -9, 92], [-516.8, 3, 92], [-519.7, 15.5, 92], [-521, 28.3, 93], [-521.4, 41.3, 94], [-521.4, 54.5, 96], [-521.3, 67.9, 97], [-521, 81.5, 99], [-520.9, 95.3, 100], [-521.1, 108.7, 92], [-521.4, 120.7, 82], [-521.6, 131.4, 73], [-520.8, 141.4, 71], [-518.5, 151, 71], [-515.6, 160.5, 71], [-512.2, 169.8, 72], [-507.9, 178.8, 72], [-502.5, 187.2, 72], [-495.9, 194.6, 71], [-488.2, 200.6, 68], [-479.8, 204.8, 66], [-470.9, 207, 65], [-462.4, 207.4, 60], [-454.4, 206, 58], [-446.5, 203.2, 58], [-439.1, 200.6, 59], [-431.6, 197.5, 59], [-424.1, 193.9, 60], [-416.4, 190.3, 62], [-408.6, 186.6, 63], [-400.5, 182.8, 65], [-392.3, 179, 66], [-383.9, 175.1, 67], [-375.3, 171.3, 68], [-366.6, 167.3, 70], [-357.7, 163.2, 71], [-348.7, 159, 72], [-339.6, 154.8, 73], [-330.3, 150.5, 74], [-320.8, 146.1, 76], [-311.2, 141.7, 77], [-301.5, 137.2, 78], [-291.6, 132.7, 79], [-281.6, 128, 80], [-271.5, 123.4, 81], [-261.2, 118.6, 82], [-250.9, 113.8, 83], [-240.4, 108.9, 84], [-229.8, 103.9, 85], [-219.1, 98.9, 86], [-208.2, 93.9, 87], [-197.3, 88.8, 87], [-186.2, 83.7, 88], [-175, 78.5, 89], [-163.7, 73.2, 90], [-152.3, 68, 91], [-140.8, 62.6, 92], [-129.2, 57.3, 92], [-117.5, 51.9, 93], [-105.7, 46.4, 94], [-93.8, 40.9, 95], [-81.8, 35.3, 96], [-69.7, 29.7, 96], [-57.5, 24.1, 97], [-45.3, 18.4, 98], [-32.9, 12.7, 98], [-20.5, 6.9, 99], [-7.9, 1.1, 100], [4.7, -4.8, 100], [17.4, -10.7, 101], [30.6, -16.8, 102], [43, -22.5, 102], [56, -28.5, 103], [69, -34.5, 104], [82.2, -40.4, 104], [95.4, -46.3, 105], [108.7, -52.3, 105], [122.2, -58.2, 106], [135.7, -64.2, 107], [149.2, -70.2, 107], [162.9, -76.3, 108], [176.5, -82.4, 108], [190.3, -88.5, 108], [204, -94.6, 109], [217.8, -100.8, 109], [231.7, -107, 109], [245.6, -113.2, 109], [259.5, -119.4, 110], [273.4, -125.6, 110], [287.3, -131.9, 110], [301.2, -138.2, 110], [315.1, -144.5, 110], [329, -150.9, 110], [342.9, -157.2, 110], [356.9, -163.6, 110], [370.8, -169.9, 110], [384.8, -176.3, 110], [398.8, -182.6, 110], [412.7, -189, 110], [426.2, -195.1, 102], [438.4, -200.7, 91], [449.4, -206, 87], [459.7, -212.2, 84], [468.7, -219.4, 82], [476.4, -227.7, 80], [482.6, -236.8, 79], [487.5, -246.5, 77], [490.8, -256.5, 75], [492.2, -266.7, 72], [491.7, -276.5, 70], [489.3, -285.7, 65], [485.3, -293.7, 63], [479.9, -300.4, 61], [473.4, -305.5, 59], [466.1, -309, 58], [458.3, -311.1, 58], [450.2, -311.6, 58], [442.2, -310.8, 59], [434.1, -309, 60], [425.7, -306.6, 61], [418, -303.7, 62], [410.4, -299.4, 63], [403.2, -293.8, 64], [396.9, -287.8, 65], [391, -280.9, 67], [385.1, -273.6, 68], [379, -266.3, 70], [372.7, -258.8, 71], [366.1, -251.4, 73], [359, -243.6, 74], [352.1, -236.3, 75], [344.7, -228.8, 77], [337, -221.3, 78], [329, -213.9, 79], [320.2, -206.5, 80], [311.7, -199.8, 82], [302.5, -193.1, 83], [292.9, -186.7, 84], [282.9, -180.7, 85], [272.5, -175.1, 85], [261.8, -169.8, 86], [250.8, -164.9, 87], [239.5, -160.4, 88], [228, -156.3, 89], [216.1, -152.7, 89], [204.1, -149.5, 90], [191.9, -146.6, 91], [179.5, -144.2, 91], [167, -141.9, 92], [154.4, -139.6, 92], [141.8, -136.9, 93], [129.2, -133.7, 94], [116.9, -129.6, 94], [104.8, -124.6, 94], [92.2, -119.6, 95], [80.2, -115, 96], [67.7, -110.4, 96], [55.2, -105.6, 97], [42.6, -100.7, 98], [29.9, -95.9, 98], [17.4, -91.3, 91], [6.1, -87.2, 81], [-4.4, -84.3, 78], [-15, -83.2, 76], [-25.4, -84, 73], [-35, -86.6, 71], [-43.8, -91, 70], [-51.4, -96.9, 68], [-57.4, -104.1, 67], [-61.9, -112.1, 66], [-65, -121.1, 66], [-67, -129.8, 67], [-68.8, -138.9, 67], [-70.4, -148.1, 68], [-71.7, -157.5, 68], [-72.6, -167, 69], [-73.3, -176.6, 70], [-74.2, -186.3, 70], [-75.2, -196, 71], [-76.2, -205.8, 71], [-77.2, -215.6, 72], [-78.3, -225.6, 72], [-79.9, -235.4, 72], [-82.2, -245.3, 73], [-84.6, -255.1, 73], [-86.9, -265.1, 74], [-89.2, -275.1, 74], [-91.4, -284.7, 67], [-93.7, -293.3, 63], [-97.5, -301.4, 61], [-102.5, -307.6, 58], [-108.7, -312.5, 56], [-115.7, -315.5, 54], [-122.7, -316.8, 49], [-129.4, -316.1, 48], [-135.4, -313.7, 46], [-140.3, -309.7, 45], [-143.9, -304.5, 45], [-145.9, -298.6, 46], [-146.5, -292.1, 47], [-146.4, -285.2, 50], [-146.1, -278.4, 52], [-145.8, -271, 54], [-145.5, -263.3, 57], [-145.2, -255.3, 59], [-144.9, -247, 61], [-144.5, -238.5, 63], [-144.1, -229.6, 65], [-143.7, -220.5, 67], [-143, -211.2, 69], [-142.2, -201.6, 70], [-141.3, -191.7, 72], [-140.5, -181.6, 74], [-139.8, -171.2, 76], [-140.2, -160.6, 77], [-141.7, -149.6, 78], [-144.2, -139.3, 79], [-147.9, -128.9, 80], [-152.8, -118.8, 81], [-159, -109.3, 82], [-166.4, -100.7, 82], [-174.9, -93.1, 82], [-184.3, -86.5, 83], [-194.1, -80.3, 84], [-204.5, -74.7, 85], [-215.3, -70, 85], [-226.5, -65.9, 86], [-238.1, -62.7, 87], [-249.9, -60.2, 87], [-261.9, -58.7, 88], [-274.1, -58.3, 88], [-286.3, -58.8, 88], [-298.5, -59.9, 88], [-310.6, -61.5, 89], [-322.8, -63.4, 89], [-335.2, -64.7, 89], [-347.6, -64.7, 89], [-359.9, -63.7, 90], [-372.4, -62.9, 90], [-384.9, -62.4, 91], [-397.6, -61.9, 91], [-410.3, -61.4, 92], [-423, -60.9, 92], [-435.9, -60.3, 93], [-448.7, -58.7, 93], [-461.1, -55.6, 92], [-472.9, -51, 89], [-483.5, -45, 87], [-492.8, -37.4, 85], [-500.7, -28.7, 84], [-507.2, -19, 84], [-512.6, -8.5, 85], [-516.9, 2.9, 85], [-519.3, 14, 85], [-520, 25.8, 85], [-519.7, 37.7, 87], [-519.3, 49.9, 88], [-519.3, 62.3, 90], [-519.5, 74.9, 91], [-520, 87.7, 93], [-520.5, 100.7, 94], [-521.2, 113.7, 92], [-521.9, 125.9, 83], [-522.4, 136.8, 76], [-522.2, 147.4, 76], [-520.2, 157.6, 74], [-516.4, 167.1, 73], [-511.2, 175.8, 73], [-505.4, 184.3, 74], [-498.5, 191.9, 73], [-490.8, 197.9, 72], [-481.8, 202.3, 71], [-472.4, 204.9, 69], [-463, 205.5, 67], [-452.5, 204, 67], [-443.5, 201.6, 67], [-434.4, 199.1, 68], [-425.1, 195.8, 69], [-416.6, 192, 70], [-407.6, 187.9, 72], [-398.5, 183.7, 73], [-389.2, 179.5, 74], [-379.8, 175.3, 75], [-370.3, 171, 76], [-360.6, 166.6, 77], [-350.8, 162, 78], [-340.9, 157.4, 79], [-330.9, 152.7, 80], [-320.8, 147.9, 81], [-310.5, 143, 82], [-300.2, 138, 83], [-289.7, 133, 84], [-279.2, 127.8, 85], [-268.5, 122.6, 86], [-257.7, 117.4, 87], [-246.8, 112.1, 88], [-235.8, 106.7, 89], [-224.7, 101.3, 89], [-213.5, 95.8, 90], [-202.2, 90.3, 91], [-190.8, 84.7, 92], [-179.2, 79.1, 93], [-167.6, 73.5, 93], [-155.9, 67.8, 94], [-144.1, 62, 95], [-132.2, 56.2, 96], [-120.2, 50.4, 96], [-108.2, 44.5, 97], [-96, 38.6, 98], [-83.7, 32.7, 98], [-71.3, 26.8, 99], [-58.8, 21, 100], [-46.1, 15.2, 100], [-33.4, 9.3, 101], [-20.6, 3.5, 102], [-7.7, -2.5, 102], [5.2, -8.4, 103], [18.2, -14.4, 104], [31.3, -20.5, 104], [44.5, -26.5, 105], [57.8, -32.6, 105], [71.1, -38.8, 106], [84.5, -45, 106], [97.9, -51.1, 107], [109.6, -56.5, 107], [109.6, -56.5, 107], [109.6, -56.5, 107]];
            window.__autopilot = ap;
            window.__autopilotState = null;
            setInterval(() => {
              if (!ap.on) return;
              try {
                if (typeof View === 'undefined' || typeof Engine === 'undefined' || !Engine.st) return;
                const es = Engine.st;
                // Hidden Valley test/event driving (pure pursuit)
                if (typeof Test !== 'undefined' && Test.active) {
                  const tgt = window.__vpadTarget;
                  const v = Test.v, kmhT = v * 3.6;
                  let tx = Test.x + 20, tz = Test.z, targetKmh = 50;
                  if (Test.kind === 'circuit' && Test.trackPts) {
                    const pts = Test.trackPts, n = Test.trackN;
                    const ahead = Math.round(6 + v * 0.7);
                    const p = pts[(Test.lastIdx + ahead) % n];
                    tx = p.x; tz = p.z;
                    const p2 = pts[(Test.lastIdx + ahead * 3) % n];
                    const bend = Math.abs(Math.atan2(p2.x - p.x, -(p2.z - p.z)) - Math.atan2(p.x - Test.x, -(p.z - Test.z)));
                    targetKmh = bend > 0.9 ? 26 : bend > 0.5 ? 40 : bend > 0.25 ? 60 : 95;
                  } else if (Test.kind === 'slalom' || Test.kind === 'fig8') {
                    const G = Test.kind === 'slalom' ? GHOST_SLALOM : GHOST_FIG8;
                    if ((Test.t || 0) < 1) ap.ghostIdx2 = 0;
                    let bi = 0, bd = 1e18; const from = ap.ghostIdx2 || 0;
                    for (let k = -5; k < 60; k++) {
                      const i = Math.max(0, Math.min(G.length - 1, from + k));
                      const dx = G[i][0] - Test.x, dz = G[i][1] - Test.z, d = dx * dx + dz * dz;
                      if (d < bd) { bd = d; bi = i; }
                    }
                    ap.ghostIdx2 = bi;
                    const ahead = Math.round(3 + v * 0.25);
                    const p = G[Math.min(G.length - 1, bi + ahead)];
                    tx = p[0]; tz = p[1];
                    targetKmh = Test.kind === 'slalom' ? 42 : 24;
                  } else if (Test.kind === 'brake') {
                    tx = Test.x + 30; tz = 0; targetKmh = Test.x > 0 ? 0 : (Test.x > -60 ? 40.3 : 42);
                  } else if (Test.kind === 'fig8') {
                    // lemniscate around centers (-8.5,0),(8.5,0), radius 8.5
                    const side = Test.x < 0 ? -8.5 : 8.5;
                    const ang = Math.atan2(Test.z, Test.x - side);
                    const dir = side < 0 ? 1 : -1;
                    const na = ang + dir * 0.4;
                    tx = side + Math.cos(na) * 8.5; tz = Math.sin(na) * 8.5;
                    targetKmh = 28;
                  }
                  const desired = Math.atan2(tx - Test.x, -(tz - Test.z));
                  let err = desired - Test.heading;
                  while (err > Math.PI) err -= 2 * Math.PI;
                  while (err < -Math.PI) err += 2 * Math.PI;
                  const steer = Math.max(-1, Math.min(1, err * (Test.kind === 'circuit' ? 0.9 : 1.6)));
                  let throttle = Math.max(0, Math.min(0.9, 0.25 + (targetKmh - kmhT) * 0.05));
                  if (Test.kind === 'circuit' && kmhT > targetKmh - 6) throttle = 0; // coast like the reference lap
                  let brake = 0, regen = false;
                  if (targetKmh === 0) { throttle = 0; brake = 1; regen = true; }
                  else if (kmhT > targetKmh + 8) { throttle = 0; regen = true; brake = 0.5; }
                  // Wall recovery: reverse out if stuck
                  const nowMs = Date.now();
                  if (kmhT < 5 && Test.state === 'run') {
                    if (!ap.hvStuckSince) ap.hvStuckSince = nowMs;
                    else if (nowMs - ap.hvStuckSince > 3000 && !ap.hvRecoverUntil) ap.hvRecoverUntil = nowMs + 4000;
                  } else if (!ap.hvRecoverUntil) ap.hvStuckSince = 0;
                  if (ap.hvRecoverUntil) {
                    if (nowMs < ap.hvRecoverUntil) {
                      try { es.gear = 'R'; } catch (e) {}
                      Object.assign(tgt, { steer: steer > 0 ? -0.8 : 0.8, throttle: 0.5, brake: 0, regen: false, rampSec: 0.2 });
                      window.__autopilotState = { kmh: Math.round(kmhT * 10) / 10, km: es.km, test: Test.kind, recovering: true, crashed: false, buttons: [] };
                      return;
                    }
                    ap.hvRecoverUntil = 0; ap.hvStuckSince = 0;
                    try { es.gear = 'D'; } catch (e) {}
                  }
                  Object.assign(tgt, { steer, throttle, brake, regen, rampSec: 0.2 });
                  window.__autopilotState = { kmh: Math.round(kmhT * 10) / 10, km: es.km, test: Test.kind, x: Math.round(Test.x), z: Math.round(Test.z), best: Test.best, laps: (Test.laps || []).length, tstate: Test.state, tt: Math.round((Test.t||0)*10)/10, coneHit: !!Test.coneHit, brakeEntry: Test.brakeEntry, brakeDist: Test.brakeDist, f8: Test.f8 || null, progress: Test.progress, crashed: false, buttons: [] };
                  return;
                }
                const kmh = es.v * 3.6;
                // Ground velocity from actual body position (includes
                // lateral slide / being blown), unlike wheel/body speed.
                let groundKmh = kmh, latVel = 0;
                try {
                  const nowT = performance.now();
                  if (ap.prevPos && View.cx !== undefined) {
                    const scale = (typeof Route !== 'undefined' && Route.scaleAt) ? Math.max(1, Route.scaleAt(es.km)) : 1;
                    const dt = Math.max(0.01, ((nowT - ap.prevPos.t) / 1000) * scale);
                    const vx = (View.cx - ap.prevPos.x) / dt;
                    const vz = (View.cz - ap.prevPos.z) / dt;
                    groundKmh = Math.hypot(vx, vz) * 3.6;
                    const rh = View.ch - (View.relHeading || 0);
                    latVel = vx * Math.cos(rh) + vz * Math.sin(rh);
                  }
                  if (View.cx !== undefined) ap.prevPos = { x: View.cx, z: View.cz, t: nowT };
                } catch (e) {}
                const stormStop = (es.tipRatio || 0) > 0.35 || Math.abs(latVel) > 3 || (ap.holding && ((es.tipRatio || 0) > 0.2 || Math.abs(latVel) > 1));
                ap.holding = stormStop;
                const laneTarget = stormStop ? -6.8 : ap.lane;
                const latErr = laneTarget - View.lateral;
                let desiredHeading = Math.max(-0.22, Math.min(0.22, latErr * 0.12));
                // Feed-forward road curvature ahead.
                try {
                  const ahead = View.roadPoint(View.s + Math.max(30, es.v * 2.5));
                  const here = View.roadPoint(View.s);
                  let dh = ahead.h - here.h;
                  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
                  desiredHeading += Math.max(-0.25, Math.min(0.25, dh * 0.6));
                } catch (e) {}
                // Obstacle avoidance: try candidate headings, simulate the
                // arc ahead against the simulator's collision grid, and
                // pick the clearest one closest to the desired heading.
                let avoidOffset = 0, obstacleNear = false;
                try {
                  if (typeof Collide !== 'undefined' && View.cx !== undefined) {
                    const look = Math.max(25, Math.min(65, es.v * 4));
                    let dyn = [];
                    try { dyn = (View.dynColliders(es) || []).filter(d => Math.abs((d.v || 0) - es.v) > 2); } catch (e) {}
                    let bestScore = -1e9;
                    for (const off of [-0.3, -0.18, -0.09, 0, 0.09, 0.18, 0.3]) {
                      let x = View.cx, z = View.cz, h = View.ch;
                      const targetH = (View.ch - (View.relHeading || 0)) + desiredHeading + off;
                      let clear = look;
                      for (let d = 2; d <= look; d += 2) {
                        let dh = targetH - h;
                        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
                        h += Math.max(-0.08, Math.min(0.08, dh * 0.25));
                        x += Math.sin(h) * 2; z -= Math.cos(h) * 2;
                        if (Collide.test(x, z, h, 5.8, 2.0, dyn)) { clear = d; break; }
                      }
                      const score = clear * 2 - Math.abs(off) * 90 - Math.abs(off - (ap.avoidSm || 0)) * 50;
                      if (score > bestScore) { bestScore = score; avoidOffset = off; obstacleNear = clear < 28; }
                    }
                  }
                } catch (e) {}
                ap.avoidSm = (ap.avoidSm || 0) + (avoidOffset - (ap.avoidSm || 0)) * 0.25;
                const relH = View.relHeading || 0;
                const relHRate = (relH - (ap.prevRelH ?? relH)) / 0.05;
                ap.prevRelH = relH;
                const steer = Math.max(-1, Math.min(1,
                  (desiredHeading + ap.avoidSm - relH) * 2.4 - relHRate * 0.06));
                let target = ap.targetKmh;
                try {
                  if (typeof Orders !== 'undefined' && Orders.cur && Orders.cur.v) target = Orders.cur.v;
                  if (typeof speedLimitAt === 'function') target = Math.min(target, speedLimitAt(es.km), speedLimitAt(es.km + 0.25));
                } catch (e) {}
                if (Math.abs(latErr) > 2) target = Math.min(target, 30);
                if ((es.tipRatio || 0) > 0.6) target = Math.min(target, 25);
                else if ((es.tipRatio || 0) > 0.45) target = Math.min(target, 40);
                if (obstacleNear) target = Math.min(target, 50);
                if (stormStop) target = 0;
                try { if (typeof Scenario !== 'undefined' && Scenario.cur && Scenario.cur.id === 'storm') target = Math.min(target, 35); } catch (e) {}
                // Stop-type tasks: event missions, CS, driver change, red light
                let stopAtKm = null;
                try {
                  const ev = (typeof EventGame !== 'undefined' && EventGame.active) ? EventGame.MISSIONS[EventGame.mi] : null;
                  if (ev && ev.id === 'eco') target = 80;
                  if (ev && (ev.id === 'desert' || ev.id === 'pa')) target = Math.min(Math.max(target, 85), 90);
                  if (typeof RP_CS !== 'undefined') {
                    const cs = RP_CS.find(c => !es.passedCP.has(c.km) && c.km > es.km - 0.05);
                    if (cs && cs.km - es.km < 1.2 && (!ev || ev.id === 'cs')) stopAtKm = cs.km;
                  }
                  if (!ev && typeof RP_RULES !== 'undefined' && !es.dcDone && RP_RULES.driverChange.km - es.km < 1.2 && RP_RULES.driverChange.km > es.km - 0.05) stopAtKm = RP_RULES.driverChange.km + 0.05;
                  if (View.redSignalKm != null && View.redSignalKm > es.km && View.redSignalKm - es.km < 0.15) stopAtKm = View.redSignalKm - 0.02;
                } catch (e) {}
                if (stopAtKm != null) {
                  const distM = (stopAtKm - es.km) * 1000;
                  if (distM < 250) target = Math.min(target, 20);
                  if (distM < 80) target = Math.min(target, Math.max(0, distM / 8));
                  if (distM <= 5) target = 0;
                }
                const speedErr = target - kmh;
                let throttle = Math.max(0, Math.min(0.85, 0.16 + speedErr * 0.04));
                let brake = 0, regen = false;
                if (speedErr < -2) { throttle = 0; regen = true; }
                if (speedErr < -5) { brake = 0.25; }
                if (speedErr < -10) { brake = 1; }
                if (Math.abs(latErr) > 3.5) throttle = Math.min(throttle, 0.3);
                if (obstacleNear && kmh > 52) { throttle = 0; regen = true; brake = Math.max(brake, 0.3); }
                if (stormStop && kmh > 3) { throttle = 0; regen = true; brake = 1; }
                if (stormStop && kmh <= 3) { throttle = 0; brake = 0.6; }
                // Stuck recovery: wedged or facing backwards at low speed
                // for a while -> reverse out with opposite lock, then go.
                const nowMs = Date.now();
                if (kmh < 8 && Math.abs(View.relHeading || 0) > 1.0 && !es.camp && es.stopTimer <= 0) {
                  if (!ap.stuckSince) ap.stuckSince = nowMs;
                  else if (nowMs - ap.stuckSince > 8000 && !ap.recoverUntil) {
                    ap.recoverUntil = nowMs + 4500;
                    try { es.gear = 'R'; } catch (e) {}
                  }
                } else if (!ap.recoverUntil) ap.stuckSince = 0;
                if (ap.recoverUntil) {
                  if (nowMs < ap.recoverUntil) {
                    Object.assign(tgt, { steer: (View.relHeading > 0 ? -0.8 : 0.8),
                      throttle: 0.45, brake: 0, regen: false, rampSec: 0.3 });
                    window.__autopilotState = { recovering: true, kmh, km: es.km };
                    return;
                  }
                  ap.recoverUntil = 0; ap.stuckSince = 0;
                  try { es.gear = 'D'; } catch (e) {}
                }
                Object.assign(tgt, { steer, throttle, brake, regen, rampSec: 0.25 });
                window.__autopilotState = {
                  kmh: Math.round(kmh * 10) / 10, groundKmh: Math.round(groundKmh * 10) / 10, latVel: Math.round(latVel * 100) / 100,
                  lateral: Math.round(View.lateral * 100) / 100,
                  relHeading: Math.round((View.relHeading || 0) * 1000) / 1000,
                  steer: Math.round(steer * 100) / 100,
                  throttle: Math.round(throttle * 100) / 100,
                  km: Math.round(es.km * 1000) / 1000,
                  day: es.day, hour: Math.round(es.hour * 100) / 100,
                  soc: Math.round((es.soc || 0) * 1000) / 1000,
                  camp: !!es.camp, stopKind: es.stopKind || '',
                  finished: !!es.finished, competing: es.competing !== false,
                  targetKmh: target,
                  gear: es.gear || '', crashed: !!es.crashed, crashReason: es.crashReason || '',
                  viewKeys: Object.keys(View).filter(k => /anim|roo|wild|fauna/i.test(k)),
                  scenario: (typeof Scenario !== 'undefined' && Scenario.cur) ? { id: Scenario.id, goal: Scenario.cur.goal, done: Scenario.cur.done, hits: Scenario.cur.hits } : null,
                  scenarioLast: (typeof Scenario !== 'undefined') ? (Scenario.last || null) : null,
                  modal: (typeof modalPause !== 'undefined') ? !!modalPause : null,
                  buttons: [...document.querySelectorAll('button')]
                    .filter(b => b.offsetParent !== null)
                    .map(b => b.textContent.trim().slice(0, 30)).slice(0, 12),
                };
              } catch (e) { /* state not ready yet */ }
            }, 50);
            // Watchdog: close blocking dialogs so a long run never stalls.
            setInterval(() => {
              if (!ap.on) return;
              try {
                const td = document.getElementById('tilt-decide');
                if (td && !td.classList.contains('hidden') &&
                    typeof TiltDecide !== 'undefined') { TiltDecide.confirm(); return; }
                const btns = [...document.querySelectorAll('button')].filter(b =>
                  b.offsetParent !== null && !b.disabled);
                const clickText = (t) => {
                  const b = btns.find(x => x.textContent.trim().includes(t));
                  if (b) { b.click(); return true; } return false;
                };
                if (clickText('打ち合わせ終了')) return;
                const es = (typeof Engine !== 'undefined') ? Engine.st : null;
                if (es && (es.camp || es.stopTimer > 0)) clickText('早送り');
              } catch (e) {}
            }, 1000);
          })();`,
        });
      }
      await cdp.send('Page.navigate', { url: opts.url });
      await sleep((opts.loadWaitSec ?? 6) * 1000);

      const evaluate = async (expression) => {
        const r = await cdp.send('Runtime.evaluate', {
          expression, awaitPromise: true, returnByValue: true,
        });
        if (r.exceptionDetails) throw new Error('page evaluate failed');
        return r.result ? r.result.value : undefined;
      };

      if (opts.record) {
        await evaluate(`(() => {
          window.__rec = [];
          setInterval(() => {
            try {
              const es = (typeof Engine !== 'undefined') ? Engine.st : null;
              const t = (typeof Test !== 'undefined' && Test.active) ? Test : null;
              const inp = (typeof Input !== 'undefined') ? Input : {};
              window.__rec.push({
                now: Date.now(),
                steer: inp.steer, keys: inp.keys ? Object.keys(inp.keys).filter(k => inp.keys[k]) : [], gpThrottle: inp.gpThrottle, gpBrake: inp.gpBrake, gpRegen: inp.gpRegen,
                kmh: es ? Math.round(es.v * 360) / 10 : null, km: es ? es.km : null,
                test: t ? t.kind : null, x: t ? Math.round(t.x * 10) / 10 : null,
                z: t ? Math.round(t.z * 10) / 10 : null, heading: t ? t.heading : null,
                tv: t ? Math.round(t.v * 360) / 10 : null, tstate: t ? t.state : null,
                tt: t ? Math.round((t.t || 0) * 100) / 100 : null,
                coneHit: t ? !!t.coneHit : null, brakeEntry: t ? t.brakeEntry : null,
                brakeDist: t ? t.brakeDist : null, best: t ? t.best : null,
                lateral: (typeof View !== 'undefined') ? View.lateral : null,
              });
              if (window.__rec.length > 36000) window.__rec.shift();
            } catch (e) {}
          }, 50);
          return true;
        })()`);
      }
      const renderer = await evaluate(`(() => {
        try {
          const c = document.createElement('canvas');
          const gl = c.getContext('webgl2') || c.getContext('webgl');
          if (!gl) return 'no-webgl';
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        } catch (e) { return 'error: ' + e.message; }
      })()`);

      // Find a clickable element by text, preferring the topmost visible
      // one (dialogs overlay same-labelled buttons behind them).
      const findTarget = (text) => evaluate(`(() => {
        let els = [...document.querySelectorAll('button, a, [role=button]')]
          .filter(e => (e.textContent || '').includes(${JSON.stringify(text)}));
        if (!els.length) {
          els = [...document.querySelectorAll('div, section, li')]
            .filter(e => (e.textContent || '').includes(${JSON.stringify(text)}))
            .sort((a, b) => (a.offsetWidth * a.offsetHeight) - (b.offsetWidth * b.offsetHeight))
            .slice(0, 1);
        }
        let best = null;
        for (const t of els) {
          try { t.scrollIntoView({ block: 'center' }); } catch (e) {}
          const r = t.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          const top = document.elementFromPoint(x, y);
          const reachable = top && (top === t || t.contains(top));
          const cand = {
            text: t.textContent.trim().slice(0, 80), x, y,
            disabled: !!t.disabled, reachable: !!reachable,
          };
          if (reachable) best = cand; // later = higher in stacking order
          else if (!best) best = cand;
        }
        return best;
      })()`);

      let clicked = null;
      const clickTexts = Array.isArray(opts.clickSequence)
        ? opts.clickSequence : (opts.clickText ? [opts.clickText] : []);
      for (const clickText of clickTexts) {
        const target = await findTarget(clickText);
        if (!target) { clicked = null; break; }
        await sleep(300);
        // Real mouse events: some pages ignore synthetic el.click()
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved', x: target.x, y: target.y,
        });
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1,
        });
        await sleep(80);
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1,
        });
        clicked = target;
        await sleep((opts.afterClickWaitSec ?? 2) * 1000);
      }

      const screenshots = [];
      const actionLog = [];
      const takeShot = async (label) => {
        const shotMark = screenshots.length;
        const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
        screenshots.push({ atSec: label, jpegBase64: shot.data });
        if (longRun) longRun.lastShot = screenshots[screenshots.length - 1];
      };

      if (Array.isArray(opts.actions) && opts.actions.length) {
        // Timeline of driving actions, e.g.
        // [{type:'keyDown',key:'w'},{type:'wait',sec:5},{type:'shot'},
        //  {type:'keyDown',key:'a'},{type:'wait',sec:0.5},{type:'keyUp',key:'a'},
        //  {type:'keyUp',key:'w'}]
        const held = new Map(); // key -> repeat timer
        const sendKey = async (type, name, autoRepeat) => {
          const k = KEYMAP[String(name || '').toLowerCase()];
          if (!k) throw new Error('key not allowed: ' + name);
          await cdp.send('Input.dispatchKeyEvent', {
            type,
            key: k.key,
            code: k.code,
            windowsVirtualKeyCode: k.vk,
            nativeVirtualKeyCode: k.vk,
            autoRepeat: !!autoRepeat,
          });
        };
        const releaseAll = async () => {
          for (const [name, timer] of held) {
            clearInterval(timer);
            try { await sendKey('keyUp', name, false); } catch (e) {}
          }
          held.clear();
        };
        let totalWait = 0;
        try {
          for (const action of opts.actions.slice(0, 200)) {
            if (action.type === 'keyDown') {
              const name = String(action.key || '').toLowerCase();
              if (!KEYMAP[name]) throw new Error('key not allowed: ' + action.key);
              if (!held.has(name)) {
                await sendKey('keyDown', name, false);
                // Real keyboards repeat while held; some games count repeats.
                const timer = setInterval(() => {
                  sendKey('keyDown', name, true).catch(() => {});
                }, 100);
                held.set(name, timer);
              }
              actionLog.push('keyDown ' + name);
            } else if (action.type === 'keyUp') {
              const name = String(action.key || '').toLowerCase();
              if (held.has(name)) {
                clearInterval(held.get(name));
                held.delete(name);
              }
              await sendKey('keyUp', name, false);
              actionLog.push('keyUp ' + name);
            } else if (action.type === 'wait') {
              const sec = Math.min(Math.max(Number(action.sec) || 0, 0), 120);
              totalWait += sec;
              if (totalWait > (opts.longRun ? 10800 : 600)) throw new Error('actions too long');
              if (opts.longRun) {
                let left = sec;
                while (left > 0) {
                  if (abortRequested) throw new Error('aborted by /stop');
                  const step = Math.min(30, left);
                  await sleep(step * 1000);
                  left -= step;
                  if (longRun) {
                    let st = null, alive = false;
                    try { st = await evaluate('window.__autopilotState || null'); alive = true; } catch (e) {}
                    if (alive) progress();
                    longRun.log.push({ t: new Date().toISOString(), state: st });
                    if (longRun.log.length > 500) longRun.log.shift();
                    if (st && st.finished) { longRun.finishedSeen = true; left = 0; }
                  }
                }
              } else {
                await sleep(sec * 1000);
              }
              actionLog.push('wait ' + sec);
            } else if (action.type === 'shot') {
              if (screenshots.length >= (opts.longRun ? 36 : 12)) throw new Error('too many screenshots');
              await takeShot(action.label ?? screenshots.length);
              actionLog.push('shot');
            } else if (action.type === 'click') {
              const target = await findTarget(String(action.text || ''));
              if (!target) throw new Error('click target not found: ' + action.text);
              await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
              await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
              await sleep(80);
              await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
              actionLog.push('click ' + target.text);
            } else if (action.type === 'pad') {
              const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
              const values = {
                steer: clamp(action.steer, -1, 1),
                throttle: clamp(action.throttle, 0, 1),
                brake: clamp(action.brake, 0, 1),
                regen: !!action.regen,
                rampSec: clamp(action.rampSec ?? 0.5, 0.05, 10),
              };
              const ok = await evaluate(`(() => {
                if (!window.__vpadTarget) return false;
                Object.assign(window.__vpadTarget, ${JSON.stringify(values)});
                return true;
              })()`);
              if (!ok) throw new Error('virtual pad not enabled (set virtualPad:true)');
              actionLog.push('pad ' + JSON.stringify(values));
            } else if (action.type === 'select') {
              const id = String(action.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
              const val = String(action.value || '').replace(/[^a-zA-Z0-9_-]/g, '');
              const ok = await evaluate(`(() => {
                const el = document.getElementById(${JSON.stringify('ID')}.replace('ID', ${JSON.stringify(id)}));
                if (!el) return false;
                el.value = ${JSON.stringify(val)};
                el.dispatchEvent(new Event('change', { bubbles: true }));
                return el.value === ${JSON.stringify(val)};
              })()`);
              if (!ok) throw new Error('select failed: ' + id + '=' + val);
              actionLog.push('select ' + id + '=' + val);
            } else if (action.type === 'autopilot') {
              const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
              const values = {
                on: action.on !== false,
                targetKmh: clamp(action.targetKmh ?? 60, 0, 130),
                lane: clamp(action.lane ?? -1.9, -6, 6),
              };
              const ok = await evaluate(`(() => {
                if (!window.__autopilot) return false;
                Object.assign(window.__autopilot, ${JSON.stringify(values)});
                if (!window.__autopilot.on && window.__vpadTarget) {
                  Object.assign(window.__vpadTarget,
                    { steer: 0, throttle: 0, brake: 0, regen: false, rampSec: 0.5 });
                }
                return true;
              })()`);
              if (!ok) throw new Error('virtual pad not enabled (set virtualPad:true)');
              actionLog.push('autopilot ' + JSON.stringify(values));
            } else {
              throw new Error('unknown action type: ' + action.type);
            }
          }
        } finally {
          await releaseAll();
        }
        if (!screenshots.length) await takeShot('final');
      } else {
        const shotsAt = (Array.isArray(opts.shotsAtSec) && opts.shotsAtSec.length)
          ? opts.shotsAtSec.slice(0, 8) : [5];
        let elapsed = 0;
        for (const at of shotsAt) {
          const wait = Math.max(0, at - elapsed);
          await sleep(wait * 1000);
          elapsed = at;
          await takeShot(at);
        }
      }

      let fps = null;
      if (opts.measureFps !== false) {
        fps = await evaluate(`new Promise(res => {
          let n = 0; const t0 = performance.now();
          function f() { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(Math.round(n / 3 * 10) / 10); }
          requestAnimationFrame(f);
        })`);
      }

      const title = await evaluate('document.title');
      const autopilotState = await evaluate('window.__autopilotState || null').catch(() => null);
      return { ok: true, agentVersion: AGENT_VERSION, title, renderer, clicked, actionLog, autopilotState, fps, width, height, screenshots };
    } finally {
      if (opts.keepOpen) global.keepSession = { proc, cdp, url: opts.url };
      else cdp.close();
    }
  } finally {
    if (!opts.keepOpen) {
      if (process.platform === 'win32') {
        try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { timeout: 10000 }); } catch (e) {}
      } else {
        try { proc.kill('SIGKILL'); } catch (e) {}
      }
    }
  }
}

function updateUrl() {
  try {
    const cfg = fs.readFileSync(path.join(__dirname, 'update-url.txt'), 'utf8').trim();
    const u = new URL(cfg);
    if (u.protocol === 'https:' && u.hostname === 'raw.githubusercontent.com') return cfg;
  } catch (e) { /* use default */ }
  return DEFAULT_UPDATE_URL;
}

let updating = false;
async function checkForUpdate() {
  if (updating || busy) return { ok: false, error: 'busy' };
  updating = true;
  try {
    const url = updateUrl();
    const bust = '?t=' + Date.now();
    const r = await fetch(url + bust, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { ok: false, error: 'update fetch HTTP ' + r.status, url };
    const code = await r.text();
    const sigRes = await fetch(url + '.sig' + bust, { signal: AbortSignal.timeout(20000) });
    if (!sigRes.ok) return { ok: false, error: 'update signature fetch HTTP ' + sigRes.status };
    const signature = Buffer.from((await sigRes.text()).trim(), 'base64');
    const crypto = require('crypto');
    const valid = crypto.verify(null, Buffer.from(code), UPDATE_PUBLIC_KEY, signature);
    if (!valid) return { ok: false, error: 'update signature invalid, refusing' };
    const m = code.match(/const AGENT_VERSION = (\d+);/);
    if (!m) return { ok: false, error: 'version marker not found' };
    const newVersion = parseInt(m[1], 10);
    if (newVersion <= AGENT_VERSION) {
      return { ok: true, updated: false, version: AGENT_VERSION, latest: newVersion };
    }
    if (code.length > 512 * 1024) return { ok: false, error: 'update too large' };
    const dir = __dirname;
    const newPath = path.join(dir, 'agent.update.js');
    fs.writeFileSync(newPath, code);
    // Syntax-check before replacing anything.
    execFileSync(process.execPath, ['--check', newPath], { timeout: 15000 });
    fs.copyFileSync(path.join(dir, 'agent.js'), path.join(dir, 'agent.js.bak'));
    fs.renameSync(newPath, path.join(dir, 'agent.js'));
    console.log(`Updated agent v${AGENT_VERSION} -> v${newVersion}, restarting`);
    // Restart: spawn a fresh copy, then exit. The start script's log
    // redirection only applies to the first copy; the new copy appends
    // to agent.log itself via inherited stdio where possible.
    if (process.env.AGENT_SUPERVISED !== '1') {
      const child = spawn(process.execPath, [path.join(dir, 'agent.js')], {
        cwd: dir, detached: true, stdio: 'ignore',
        env: { ...process.env, AGENT_RESTART_DELAY_MS: '2000' },
      });
      child.unref();
    }
    setTimeout(() => process.exit(0), 500);
    return { ok: true, updated: true, from: AGENT_VERSION, to: newVersion };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  } finally {
    updating = false;
  }
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

const bindIP = process.env.BIND_IP || tailscaleIP() || '127.0.0.1';

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, {
      ok: true, agentVersion: AGENT_VERSION, features: ['capture', 'click', 'keys', 'virtualPad', 'autoUpdate', 'autopilot', 'longRun','pv','studio','session'],
      hostname: os.hostname(), platform: process.platform,
      browser: browserExe(), bindIP, port: PORT, busy,
    });
  }
  if (req.method === 'POST' && req.url === '/update-check') {
    checkForUpdate().then(result => sendJson(res, result.ok ? 200 : 500, result));
    return;
  }
  if (req.method === 'POST' && req.url === '/stop') {
    abortRequested = true;
    if (currentBrowserProc) {
      try {
        if (process.platform === 'win32') {
          execFileSync('taskkill', ['/PID', String(currentBrowserProc.pid), '/T', '/F']);
        } else currentBrowserProc.kill('SIGKILL');
      } catch (e) {}
      currentBrowserProc = null;
      return sendJson(res, 200, { ok: true, stopped: true });
    }
    return sendJson(res, 200, { ok: true, stopped: false });
  }
  if (req.method === 'GET' && req.url === '/stream.mjpeg') {
    if (!currentCdp) { res.writeHead(404); return res.end('no browser'); }
    res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame', 'Cache-Control': 'no-store' });
    streamClients.add(res);
    req.on('close', () => streamClients.delete(res));
    if (!screencastOn) {
      screencastOn = true;
      currentCdp.onEvent = (msg) => {
        if (msg.method !== 'Page.screencastFrame') return;
        const buf = Buffer.from(msg.params.data, 'base64');
        const head = `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`;
        for (const c of streamClients) { try { c.write(head); c.write(buf); c.write('\r\n'); } catch (e) {} }
        currentCdp.send('Page.screencastFrameAck', { sessionId: msg.params.sessionId }).catch(() => {});
      };
      currentCdp.send('Page.startScreencast', { format: 'jpeg', quality: 55, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 })
        .catch(() => { screencastOn = false; });
    }
    return;
  }
  if (req.method === 'GET' && req.url === '/view') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>PC画面</title><body style="margin:0;background:#000"><canvas id=c style="width:100vw;height:100vh;object-fit:contain"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let buf=new Uint8Array(0),busy=false;
async function draw(j){if(busy)return;busy=true;try{const b=await createImageBitmap(new Blob([j],{type:'image/jpeg'}));if(c.width!==b.width){c.width=b.width;c.height=b.height;}x.drawImage(b,0,0);b.close();}catch(e){}busy=false;}
(async()=>{const r=await fetch('/stream.mjpeg');const rd=r.body.getReader();for(;;){const{done,value}=await rd.read();if(done)break;const n=new Uint8Array(buf.length+value.length);n.set(buf);n.set(value,buf.length);buf=n;
for(;;){let s=-1,e=-1;for(let i=0;i+1<buf.length;i++){if(buf[i]===255&&buf[i+1]===216){s=i;break;}}if(s<0){buf=buf.slice(-1);break;}
for(let i=s+2;i+1<buf.length;i++){if(buf[i]===255&&buf[i+1]===217){e=i+2;break;}}if(e<0){buf=buf.slice(s);break;}
const jpg=buf.slice(s,e);buf=buf.slice(e);draw(jpg);}}})();
</script>`);
  }
  if (req.method === 'GET' && req.url.startsWith('/frame.jpg')) {
    if (!currentCdp) { res.writeHead(404); return res.end('no browser'); }
    currentCdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 })
      .then(r => { const buf = Buffer.from(r.data, 'base64'); res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'no-store' }); res.end(buf); })
      .catch(() => { res.writeHead(500); res.end('capture failed'); });
    return;
  }
  if (req.method === 'GET' && req.url === '/record') {
    if (!currentCdp) return sendJson(res, 404, { ok: false, error: 'no browser' });
    currentCdp.send('Runtime.evaluate', { expression: 'JSON.stringify(window.__rec || [])', returnByValue: true })
      .then(r => sendJson(res, 200, { ok: true, samples: JSON.parse(r.result.value || '[]') }))
      .catch(e => sendJson(res, 500, { ok: false, error: String(e.message || e) }));
    return;
  }
  if (req.method === 'GET' && req.url === '/longrun/shot') {
    if (!longRun || !longRun.lastShot) return sendJson(res, 404, { ok: false, error: 'no shot yet' });
    return sendJson(res, 200, { ok: true, shot: longRun.lastShot });
  }
  if (req.method === 'GET' && req.url === '/longrun') {
    if (!longRun) return sendJson(res, 200, { ok: true, running: false, log: [] });
    return sendJson(res, 200, { ok: true, running: longRun.running,
      startedAt: longRun.startedAt, finishedSeen: !!longRun.finishedSeen,
      error: longRun.error || null, log: longRun.log,
      result: longRun.result ? { ...longRun.result,
        screenshots: (longRun.result.screenshots || []).map(x => x.atSec) } : null });
  }
  if (req.method === 'POST' && req.url === '/longrun') {
    if (busy) return sendJson(res, 409, { ok: false, error: 'busy' });
    let data = '';
    req.on('data', c => { data += c; if (data.length > 65536) req.destroy(); });
    req.on('end', async () => {
      let opts;
      try { opts = JSON.parse(data || '{}'); } catch (e) {
        return sendJson(res, 400, { ok: false, error: 'bad json' });
      }
      let url;
      try { url = new URL(opts.url); } catch (e) {
        return sendJson(res, 400, { ok: false, error: 'bad url' });
      }
      if (!ALLOWED_HOSTS.has(url.hostname)) {
        return sendJson(res, 403, { ok: false, error: 'host not allowed: ' + url.hostname });
      }
      opts.longRun = true;
      busy = true; abortRequested = false; progress();
      longRun = { running: true, startedAt: new Date().toISOString(), log: [], result: null, error: null };
      capture(opts).then(result => {
        longRun.result = result; longRun.running = false; busy = false;
      }).catch(e => {
        longRun.error = String(e.message || e); longRun.running = false; busy = false;
      });
      sendJson(res, 200, { ok: true, started: true });
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/capture') {
    if (busy) return sendJson(res, 409, { ok: false, error: 'busy' });
    let data = '';
    req.on('data', c => { data += c; if (data.length > 65536) req.destroy(); });
    req.on('end', async () => {
      let opts;
      try { opts = JSON.parse(data || '{}'); } catch (e) {
        return sendJson(res, 400, { ok: false, error: 'bad json' });
      }
      let url;
      try { url = new URL(opts.url); } catch (e) {
        return sendJson(res, 400, { ok: false, error: 'bad url' });
      }
      if (!ALLOWED_HOSTS.has(url.hostname)) {
        return sendJson(res, 403, { ok: false, error: 'host not allowed: ' + url.hostname });
      }
      busy = true;
      try {
        const result = await capture(opts);
        sendJson(res, 200, result);
      } catch (e) {
        sendJson(res, 500, { ok: false, error: String(e.message || e) });
      } finally {
        busy = false;
      }
    });
    return;
  }

  // PV撮影キット専用: 決まった3ファイルだけ受け取り、決まったフォルダで pv.js だけ実行する
  if (req.method === 'POST' && req.url.startsWith('/pv/upload')) {
    const name = new URL(req.url, 'http://x').searchParams.get('name');
    if (!['pv.js','bgm.wav','package.json'].includes(name)) return sendJson(res,400,{ok:false,error:'bad name'});
    const dir = path.join(__dirname,'pv-kit'); fs.mkdirSync(dir,{recursive:true});
    const chunks=[]; let size=0;
    req.on('data',c=>{size+=c.length; if(size>40*1024*1024) req.destroy(); else chunks.push(c);});
    req.on('end',()=>{ fs.writeFileSync(path.join(dir,name),Buffer.concat(chunks)); sendJson(res,200,{ok:true,name,size}); });
    return;
  }
  if (req.method === 'POST' && req.url.startsWith('/pv/run')) {
    if (busy) return sendJson(res,409,{ok:false,error:'busy'});
    const modeParam = new URL(req.url,'http://x').searchParams.get('mode');
    const mode = modeParam==='test' ? ['--test'] : modeParam==='encode' ? ['--encode'] : [];
    const dir = path.join(__dirname,'pv-kit');
    if (!fs.existsSync(path.join(dir,'pv.js'))) return sendJson(res,400,{ok:false,error:'pv.js not uploaded'});
    busy=true; progress(); const pvBeat=setInterval(progress,30000);
    global.pvJob={running:true,startedAt:new Date().toISOString(),log:'',error:null,mode:mode[0]||'full'};
    const { spawn } = require('child_process');
    const npm = process.platform==='win32' ? 'npm.cmd' : 'npm';
    const run=(cmd,args)=>new Promise((resolve,reject)=>{
      const p=spawn(cmd,args,{cwd:dir,shell:process.platform==='win32' && cmd.endsWith('.cmd')});
      p.stdout.on('data',d=>{global.pvJob.log=(global.pvJob.log+String(d)).slice(-8000); progress();});
      p.stderr.on('data',d=>{global.pvJob.log=(global.pvJob.log+String(d)).slice(-8000); progress();});
      p.on('error',reject); p.on('close',c=>c===0?resolve():reject(new Error(cmd+' exit '+c)));
    });
    // ffmpeg encode is silent for minutes (loglevel error): heartbeat so
    // the 3-minute no-progress watchdog does not kill the agent mid-encode.
    const heartbeat = setInterval(progress, 30000);
    (async()=>{
      try{
        if(!fs.existsSync(path.join(dir,'node_modules'))) await run(npm,['install','--no-audit','--no-fund']);
        await run(process.execPath,['pv.js',...mode]);
      }catch(e){ global.pvJob.error=String(e.message||e); }
      clearInterval(heartbeat);
      global.pvJob.running=false; busy=false; clearInterval(pvBeat);
    })();
    return sendJson(res,200,{ok:true,started:true});
  }
  if (req.method === 'GET' && req.url === '/pv/status') {
    const dir=path.join(__dirname,'pv-kit');
    const files=fs.existsSync(dir)?fs.readdirSync(dir):[];
    const frames=fs.existsSync(path.join(dir,'frames-test'))?fs.readdirSync(path.join(dir,'frames-test')).length:0;
    return sendJson(res,200,{ok:true,job:global.pvJob||null,files,framesTest:frames,
      mp4:fs.existsSync(path.join(dir,'pv.mp4'))?fs.statSync(path.join(dir,'pv.mp4')).size:0});
  }
  if (req.method === 'GET' && req.url === '/pv/file') {
    const f=path.join(__dirname,'pv-kit','pv.mp4');
    if(!fs.existsSync(f)) return sendJson(res,404,{ok:false,error:'no pv.mp4'});
    res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':fs.statSync(f).size});
    return fs.createReadStream(f).pipe(res);
  }

  // BWSC Research Studio専用: 固定ファイルだけ受け取り、固定コミット・固定コマンドだけ実行する
  const studioRoot = path.join(__dirname, 'studio-work');
  const studioRepo = path.join(studioRoot, 'energy-management-f90fa788d1b9b47107af20dbbc9d6e0219851c4e');
  const studioDir = path.join(studioRepo, 'research-studio');
  const studioRef = path.join(studioRoot, 'public-ref');
  const studioAudits = path.join(studioRoot, 'audits');
  const studioRun = (cmd, args, cwd) => new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32' && cmd.endsWith('.cmd') });
    p.stdout.on('data', d => { global.studioJob.log = (global.studioJob.log + String(d)).slice(-12000); progress(); });
    p.stderr.on('data', d => { global.studioJob.log = (global.studioJob.log + String(d)).slice(-12000); progress(); });
    p.on('error', reject);
    p.on('close', c => c === 0 ? resolve() : reject(new Error(cmd + ' exit ' + c)));
  });
  const studioJobStart = (mode, fn) => {
    if (busy) return sendJson(res, 409, { ok: false, error: 'busy' });
    busy = true; progress();
    global.studioJob = { running: true, startedAt: new Date().toISOString(), log: '', error: null, mode };
    const heartbeat = setInterval(progress, 30000);
    (async () => {
      try { await fn(); } catch (e) { global.studioJob.error = String(e.message || e); }
      clearInterval(heartbeat);
      global.studioJob.running = false; busy = false;
    })();
    return sendJson(res, 200, { ok: true, started: true, mode });
  };
  if (req.method === 'POST' && req.url.startsWith('/studio/upload')) {
    const name = new URL(req.url, 'http://x').searchParams.get('name');
    const allowed = {
      'README.md': 'research-studio/README.md', 'DEVELOPMENT.md': 'research-studio/DEVELOPMENT.md',
      'package.json': 'research-studio/package.json', 'package-lock.json': 'research-studio/package-lock.json',
      'baseline.js': 'research-studio/baseline.js', 'reference-lock.json': 'research-studio/reference-lock.json',
      'cli.js': 'research-studio/cli.js', 'main.js': 'research-studio/main.js',
      'preload.js': 'research-studio/preload.js', 'index.html': 'research-studio/index.html',
      'renderer.js': 'research-studio/renderer.js', 'style.css': 'research-studio/style.css',
      'baseline.test.js': 'research-studio/test/baseline.test.js',
      'public-ref.zip': 'public-ref.zip',
    };
    if (!allowed[name]) return sendJson(res, 400, { ok: false, error: 'bad name' });
    const dest = path.join(studioRoot, 'incoming', allowed[name]);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const ws = fs.createWriteStream(dest);
    let size = 0;
    req.on('data', c => { size += c.length; if (size > 500 * 1024 * 1024) req.destroy(); });
    req.pipe(ws);
    ws.on('finish', () => sendJson(res, 200, { ok: true, name, size }));
    ws.on('error', e => sendJson(res, 500, { ok: false, error: String(e.message || e) }));
    return;
  }
  if (req.method === 'POST' && req.url === '/studio/setup') {
    return studioJobStart('setup', async () => {
      fs.mkdirSync(studioRoot, { recursive: true });
      global.studioJob.log += 'node ' + process.version + '\n';
      if (!fs.existsSync(path.join(studioRepo, 'analysis', 'eval-pol.js'))) {
        const url = 'https://codeload.github.com/kentarokiyono/energy-management/zip/f90fa788d1b9b47107af20dbbc9d6e0219851c4e';
        global.studioJob.log += 'downloading fixed commit archive\n';
        const r = await fetch(url);
        if (!r.ok) throw new Error('archive download HTTP ' + r.status);
        const zipPath = path.join(studioRoot, 'repo.zip');
        fs.writeFileSync(zipPath, Buffer.from(await r.arrayBuffer()));
        if (process.platform === 'win32') {
          await studioRun('powershell.exe', ['-NoProfile', '-Command',
            "Expand-Archive -Force -LiteralPath '" + zipPath + "' -DestinationPath '" + studioRoot + "'"], studioRoot);
        } else {
          await studioRun('unzip', ['-o', zipPath, '-d', studioRoot], studioRoot);
        }
      }
      const incoming = path.join(studioRoot, 'incoming', 'research-studio');
      if (!fs.existsSync(path.join(incoming, 'cli.js'))) throw new Error('research-studio files not uploaded');
      fs.cpSync(incoming, studioDir, { recursive: true });
      const refZip = path.join(studioRoot, 'incoming', 'public-ref.zip');
      if (fs.existsSync(refZip) && !fs.existsSync(studioRef)) {
        if (process.platform === 'win32') {
          await studioRun('powershell.exe', ['-NoProfile', '-Command',
            "Expand-Archive -Force -LiteralPath '" + refZip + "' -DestinationPath '" + studioRoot + "'"], studioRoot);
        } else {
          await studioRun('unzip', ['-o', refZip, '-d', studioRoot], studioRoot);
        }
      }
      fs.mkdirSync(studioAudits, { recursive: true });
      const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      await studioRun(npm, ['ci', '--no-audit', '--no-fund'], studioDir);
      global.studioJob.log += 'setup done; public-ref ' + (fs.existsSync(studioRef) ? 'present' : 'MISSING') + '\n';
    });
  }
  if (req.method === 'POST' && req.url.startsWith('/studio/run')) {
    const q = new URL(req.url, 'http://x').searchParams;
    const action = q.get('action');
    const plan = q.get('plan') || 'B0';
    const plans = ['B0', 'B0cs', 'N0', 'N0cs', 'NL', 'NLcs', 'NLcs-pre5'];
    if (!plans.includes(plan)) return sendJson(res, 400, { ok: false, error: 'bad plan' });
    const argMap = {
      status: ['cli.js', 'status', studioRef, studioAudits],
      audit200: ['cli.js', 'audit', studioRef, studioAudits, plan, '200'],
      audit4000: ['cli.js', 'audit', studioRef, studioAudits, plan, '4000'],
      run: ['cli.js', 'run', studioRef, studioAudits, plan],
      test: ['test/baseline.test.js'],
    };
    if (!argMap[action]) return sendJson(res, 400, { ok: false, error: 'bad action' });
    if (!fs.existsSync(path.join(studioDir, 'cli.js'))) return sendJson(res, 400, { ok: false, error: 'setup not done' });
    return studioJobStart(action + ':' + plan, async () => {
      await studioRun(process.execPath, argMap[action], studioDir);
      global.studioJob.log += '\nDONE ' + action + ' ' + plan + '\n';
    });
  }
  if (req.method === 'GET' && req.url === '/studio/status') {
    return sendJson(res, 200, {
      ok: true, job: global.studioJob || null, node: process.version,
      repo: fs.existsSync(path.join(studioRepo, 'analysis', 'eval-pol.js')),
      studio: fs.existsSync(path.join(studioDir, 'cli.js')),
      electron: fs.existsSync(path.join(studioDir, 'node_modules', 'electron')),
      publicRef: fs.existsSync(studioRef),
      audits: fs.existsSync(studioAudits) ? fs.readdirSync(studioAudits) : [],
    });
  }


  // 開いたまま操作するセッション: capture keepOpen で残したブラウザを操作する
  if (req.method === 'POST' && req.url === '/session/open') {
    if (busy) return sendJson(res, 409, { ok: false, error: 'busy' });
    if (global.keepSession) return sendJson(res, 409, { ok: false, error: 'session already open' });
    let data = '';
    req.on('data', c => { data += c; if (data.length > 65536) req.destroy(); });
    req.on('end', async () => {
      let opts;
      try { opts = JSON.parse(data || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'bad json' }); }
      let url;
      try { url = new URL(opts.url); } catch (e) { return sendJson(res, 400, { ok: false, error: 'bad url' }); }
      if (!ALLOWED_HOSTS.has(url.hostname)) return sendJson(res, 403, { ok: false, error: 'host not allowed' });
      opts.keepOpen = true;
      busy = true;
      try { sendJson(res, 200, await capture(opts)); }
      catch (e) { sendJson(res, 500, { ok: false, error: String(e.message || e) }); }
      finally { busy = false; }
    });
    return;
  }
  if (req.url.startsWith('/session/') && req.url !== '/session/open') {
    const sess = global.keepSession;
    if (!sess) return sendJson(res, 409, { ok: false, error: 'no session open' });
    const evalIn = async (expression) => {
      const r = await sess.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error('page evaluate failed');
      return r.result ? r.result.value : undefined;
    };
    const shot = async () => (await sess.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 })).data;
    if (req.method === 'GET' && req.url === '/session/shot') {
      shot().then(data => sendJson(res, 200, { ok: true, jpegBase64: data }))
        .catch(e => sendJson(res, 500, { ok: false, error: String(e.message || e) }));
      return;
    }
    if (req.method === 'POST' && req.url === '/session/close') {
      global.keepSession = null;
      try { sess.cdp.close(); } catch (e) {}
      if (process.platform === 'win32') {
        try { execFileSync('taskkill', ['/PID', String(sess.proc.pid), '/T', '/F'], { timeout: 10000 }); } catch (e) {}
      } else { try { sess.proc.kill('SIGKILL'); } catch (e) {} }
      return sendJson(res, 200, { ok: true, closed: true });
    }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 65536) req.destroy(); });
    req.on('end', async () => {
      let body;
      try { body = JSON.parse(data || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'bad json' }); }
      try {
        if (req.url === '/session/click') {
          const text = String(body.text || '');
          const target = await evalIn(`(() => {
            const els = [...document.querySelectorAll('button, a, [role=button]')]
              .filter(e => (e.textContent || '').includes(${JSON.stringify(text)}));
            let best = null;
            for (const t of els) {
              try { t.scrollIntoView({ block: 'center' }); } catch (e) {}
              const r = t.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) continue;
              best = { text: t.textContent.trim().slice(0, 80), x: r.left + r.width / 2, y: r.top + r.height / 2 };
            }
            return best;
          })()`);
          if (!target) return sendJson(res, 404, { ok: false, error: 'not found: ' + text });
          await sess.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
          await sess.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
          await sleep(80);
          await sess.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
          await sleep(Math.min(Math.max(body.waitSec ?? 2, 0), 30) * 1000);
          return sendJson(res, 200, { ok: true, clicked: target, jpegBase64: await shot() });
        }
        if (req.url === '/session/key') {
          const key = String(body.key || '');
          if (!/^[a-zA-Z0-9 ]$/.test(key) && !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Escape',' '].includes(key)) {
            return sendJson(res, 400, { ok: false, error: 'bad key' });
          }
          const type = body.down === false ? 'keyUp' : 'keyDown';
          await sess.cdp.send('Input.dispatchKeyEvent', { type, key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key });
          return sendJson(res, 200, { ok: true, key, type });
        }
        return sendJson(res, 404, { ok: false, error: 'not found' });
      } catch (e) { return sendJson(res, 500, { ok: false, error: String(e.message || e) }); }
    });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'not found' });
});

server.on('error', e => {
  console.log('Server error: ' + e.message);
  process.exit(e.code === 'EADDRINUSE' ? 2 : 1);
});
process.on('uncaughtException', e => {
  console.log('Uncaught: ' + (e.stack || e.message));
});

const listenDelay = parseInt(process.env.AGENT_RESTART_DELAY_MS || '0', 10);
setTimeout(() => {
  server.listen(PORT, bindIP, () => {
    console.log(`Muse GPU Agent v${AGENT_VERSION} listening on http://${bindIP}:${PORT}`);
    console.log(`Hostname: ${os.hostname()}`);
    console.log(`Browser: ${browserExe() || 'NOT FOUND'}`);
    if (bindIP === '127.0.0.1') {
      console.log('WARNING: Tailscale IP not found, listening on localhost only. Install/start Tailscale, then restart this agent.');
    }
    ensureWatchdogFiles();
    // Stuck watchdog: if a capture makes no progress for 3 minutes,
    // exit and let the start-agent.bat loop relaunch a fresh agent.
    setInterval(() => {
      if (busy && Date.now() - lastProgressAt > 180000) {
        console.log('No progress for 3 minutes while busy; exiting for watchdog restart.');
        process.exit(1);
      }
    }, 10000);
    // Auto-update: check shortly after start, then every 6 hours.
    setTimeout(() => { checkForUpdate().catch(() => {}); }, 30000);
    setInterval(() => { checkForUpdate().catch(() => {}); }, 6 * 60 * 60 * 1000);
  });
}, listenDelay);
