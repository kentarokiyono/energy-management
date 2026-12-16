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
const AGENT_VERSION = 47;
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
      ':loop',
      '"C:\\Program Files\\nodejs\\node.exe" agent.js >> agent.log 2>&1',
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
                    targetKmh = bend > 0.9 ? 30 : bend > 0.5 ? 48 : bend > 0.25 ? 72 : 110;
                  } else if (Test.kind === 'slalom' || Test.kind === 'combo') {
                    const cones = (Test.cones || []).map(c => c.position).filter(p => p.x > Test.x - 2).sort((a, b) => a.x - b.x);
                    if (Test.kind === 'combo' && Test.slalomT !== null && Test.x > 126) { tx = Test.x + 30; tz = 0; targetKmh = Test.x > (typeof HV !== 'undefined' ? HV.BRAKE_X : 200) ? 0 : 55; }
                    else if (cones.length) { const c = cones[0]; tx = c.x + 3; tz = (Math.round(c.x / 18) % 2 === 0) ? 2.6 : -2.6; targetKmh = 45; }
                    else { tx = 140; tz = 0; targetKmh = 50; }
                  } else if (Test.kind === 'brake') {
                    tx = Test.x + 30; tz = 0; targetKmh = Test.x > 0 ? 0 : 40.5;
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
                  const steer = Math.max(-1, Math.min(1, err * 1.6));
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
      cdp.close();
    }
  } finally {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { timeout: 10000 }); } catch (e) {}
    } else {
      try { proc.kill('SIGKILL'); } catch (e) {}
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
    const child = spawn(process.execPath, [path.join(dir, 'agent.js')], {
      cwd: dir, detached: true, stdio: 'ignore',
      env: { ...process.env, AGENT_RESTART_DELAY_MS: '2000' },
    });
    child.unref();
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
      ok: true, agentVersion: AGENT_VERSION, features: ['capture', 'click', 'keys', 'virtualPad', 'autoUpdate', 'autopilot', 'longRun'],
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
  sendJson(res, 404, { ok: false, error: 'not found' });
});

server.on('error', e => {
  console.log('Server error: ' + e.message);
  process.exit(1);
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
