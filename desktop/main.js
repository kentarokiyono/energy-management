"use strict";
/* パソコン用ソフト: サイト (index.html と js/css/assets) を自分のウィンドウで開く。
 ・ファイルは app://site/ という自前の住所で配る (ダブルクリックで開くのと違い、車体の形などの読み込みができる)
 ・設定や走行記録は、このソフトの中に保存される (ブラウザとは別) */
const { app, BrowserWindow, protocol, net, session, shell, Menu } = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");

const SITE = app.isPackaged ? path.join(process.resourcesPath, "site") : path.join(__dirname, "..");
const ORIGIN = "app://site";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);
app.commandLine.appendSwitch("force_high_performance_gpu");   // GPU が 2 つあるノート PC では、性能の高い方 (グラフィックボード) で描く
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");   // 音を最初から鳴らせる

if (!app.requestSingleInstanceLock()) app.quit();

function serve() {
  protocol.handle("app", (req) => {
    const u = new URL(req.url);
    if (req.method === "POST" && u.pathname === "/__bench") return saveBench(req, "計測結果.txt");   // 重さの計測の結果 (js/bench.js)
    if (req.method === "POST" && u.pathname === "/__perflog") return saveBench(req, "重さの記録.txt");   // 走行中の重さ (js/bench.js の PerfLog)
    let rel = decodeURIComponent(u.pathname);
    if (rel === "/" || rel === "") rel = "/index.html";
    const file = path.normalize(path.join(SITE, rel));
    if (file !== SITE && !file.startsWith(SITE + path.sep)) return new Response("forbidden", { status: 403 });
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response("not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

/* 計測の結果を exe と同じフォルダーの「計測結果.txt」に書く (書けない場所なら書類フォルダー) */
async function saveBench(req, name) {
  const text = (await req.text()).slice(0, 200000).replace(/\r?\n/g, "\r\n");
  for (const dir of [path.dirname(process.execPath), app.getPath("documents")]) {
    try { fs.writeFileSync(path.join(dir, name), "\ufeff" + text + "\r\n"); return new Response("ok"); } catch (e) { /* 次の場所へ */ }
  }
  return new Response("ng", { status: 500 });
}

function winOpts(extra) {
  return Object.assign({
    backgroundColor: "#0b0d10", autoHideMenuBar: true, icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
  }, extra);
}

function keys(win) {
  win.webContents.on("before-input-event", (e, i) => {
    if (i.type !== "keyDown") return;
    if (i.key === "F11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (i.key === "F5" || (i.control && i.key.toLowerCase() === "r")) { win.webContents.reload(); e.preventDefault(); }
    else if (i.key === "F12") { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
}

function create() {
  const win = new BrowserWindow(winOpts({ width: 1600, height: 900, show: false, title: "BWSC 3D Simulator" }));
  win.once("ready-to-show", () => { win.maximize(); win.show(); });
  keys(win);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(ORIGIN + "/")) return { action: "allow", overrideBrowserWindowOptions: winOpts({ width: 1100, height: 900 }) };   // テレメトリの監視画面など
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("did-create-window", (w) => keys(w));
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(ORIGIN + "/")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  const draw = (on) => win.webContents.executeJavaScript("window._noDraw=" + !on).catch(() => {});   // 最小化している間は描かない (走行の計算は続ける)
  win.on("minimize", () => draw(false));
  win.on("restore", () => draw(true));
  win.on("show", () => draw(true));
  win.loadURL(ORIGIN + "/index.html");
}

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  serve();
  const s = session.defaultSession;
  /* ハンコン (Logitech) の力の出力: ブラウザの「機器を選ぶ」画面の代わりに、ハンコンを選ぶ。
     機種番号 (G29・G27・G25・Driving Force GT / Pro / EX・MOMO・G923 PS 版) が合うもの > 名前がハンドルらしいもの > 1 台だけならそれ。
     マウス・キーボードの受信機を選ばない (ページ側でもジョイスティック類だけに絞って頼む) */
  const WHEEL_PIDS = [0xc24f, 0xc29b, 0xc299, 0xc29a, 0xc298, 0xc294, 0xc295, 0xca03, 0xc266, 0xc267];
  s.on("select-hid-device", (e, details, cb) => { e.preventDefault();
    const L = details.deviceList || [];
    const d = L.find(x => x.vendorId === 0x046d && WHEEL_PIDS.includes(x.productId)) || L.find(x => /wheel|racing|driving|momo|g2\d|g9\d/i.test(x.name || "")) || (L.length === 1 ? L[0] : null);
    cb(d ? d.deviceId : ""); });
  s.setPermissionCheckHandler((wc, perm, origin) => origin.startsWith(ORIGIN) || perm === "hid");
  s.setDevicePermissionHandler((d) => d.deviceType === "hid" && d.origin.startsWith(ORIGIN));
  s.setPermissionRequestHandler((wc, perm, cb) => cb(new URL(wc.getURL()).origin === ORIGIN));
  create();
});

app.on("window-all-closed", () => app.quit());
