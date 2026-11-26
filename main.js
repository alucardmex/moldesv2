// Moldes V2 - proceso principal: ventana, archivos y actualizaciones desde GitHub.
//
// Actualizaciones (igual que Editor V2): el instalador trae una copia de la interfaz (carpeta app/).
// Al abrir, la app revisa app/version.json en la rama main de github.com/alucardmex/moldesv2;
// si hay una versión nueva, descarga la carpeta app/ del repo a %APPDATA%\Moldes V2\code\<versión>
// y la usa. No hace falta reinstalar. Si un cambio necesita un instalador nuevo (minShell),
// la app lo avisa en vez de actualizarse.
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, net } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const REPO = 'alucardmex/moldesv2';
const BRANCH = 'main';
const RAW = process.env.MOLDES_RAW_URL || `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;
const ZIP = process.env.MOLDES_ZIP_URL || `https://codeload.github.com/${REPO}/zip/refs/heads/${BRANCH}`;
const BUNDLED = path.join(__dirname, 'app');

let win = null;
let code = null;            // { dir, version }
let pending = null;         // versión descargada lista para usar
let updStatus = { state: 'checking' };
let justUpdated = null;
let loaded = false;        // la ventana ya muestra la interfaz

const CONFIG = () => path.join(app.getPath('userData'), 'config.json');
const CODE_ROOT = () => path.join(app.getPath('userData'), 'code');
function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG(), 'utf8')); } catch (e) { return {}; } }
function writeConfig(c) { try { fs.writeFileSync(CONFIG(), JSON.stringify(c, null, 2)); } catch (e) {} }
function log(s) { try { fs.appendFileSync(path.join(app.getPath('userData'), 'moldes.log'), new Date().toISOString() + '  ' + s + '\n'); } catch (e) {} }

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

// ---------- Versiones del código ----------
function readVer(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')); } catch (e) { return null; }
}
function cmp(a, b) {
  const pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}
const shellOk = v => cmp(v.minShell || '0', app.getVersion()) <= 0;

// El código más nuevo y válido entre el que trae el instalador y el descargado.
function pickCode() {
  const bv = readVer(BUNDLED) || { version: '0.0.0' };
  let best = { dir: BUNDLED, version: bv.version };
  let cur = '';
  try { cur = fs.readFileSync(path.join(CODE_ROOT(), 'current.txt'), 'utf8').trim(); } catch (e) {}
  if (cur) {
    const d = path.join(CODE_ROOT(), cur), v = readVer(d);
    if (v && fs.existsSync(path.join(d, 'index.html')) && shellOk(v) && cmp(v.version, best.version) > 0) best = { dir: d, version: v.version };
  }
  return best;
}

// ---------- Descarga ----------
function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tiempo agotado')), ms))]);
}
async function remoteVersion() {
  const r = await net.fetch(RAW + 'app/version.json?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('GitHub respondió ' + r.status);
  return r.json();
}
// Lector ZIP mínimo (directorio central + deflate).
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP dañado');
  const count = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP dañado');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const ds = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const raw = buf.subarray(ds, ds + csize);
    out.push({ name, get: () => method === 0 ? raw : zlib.inflateRawSync(raw) });
  }
  return out;
}
async function downloadCode(onPct) {
  const r = await net.fetch(ZIP + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('GitHub respondió ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  const reader = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(Buffer.from(value)); got += value.length;
    if (onPct) onPct(total ? Math.round(got / total * 100) : 0);
  }
  const entries = unzip(Buffer.concat(parts));
  fs.mkdirSync(CODE_ROOT(), { recursive: true });
  const tmp = path.join(CODE_ROOT(), '_descarga-' + Date.now());
  for (const en of entries) {
    const m = en.name.match(/^[^/]+\/app\/(.+)$/);
    if (!m) continue;
    const rel = path.normalize(m[1]);
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const dst = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, en.get());
  }
  const v = readVer(tmp);
  if (!v || !fs.existsSync(path.join(tmp, 'index.html')) || !fs.existsSync(path.join(tmp, 'vendor', 'three.module.js'))) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw new Error('la descarga está incompleta');
  }
  const dest = path.join(CODE_ROOT(), v.version);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(tmp, dest);
  fs.writeFileSync(path.join(CODE_ROOT(), 'current.txt'), v.version);
  // Conserva solo las 2 versiones más recientes.
  try {
    const keep = new Set([v.version, code && code.version]);
    for (const d of fs.readdirSync(CODE_ROOT())) {
      const full = path.join(CODE_ROOT(), d);
      if (d !== 'current.txt' && !keep.has(d) && fs.statSync(full).isDirectory()) fs.rmSync(full, { recursive: true, force: true });
    }
  } catch (e) {}
  return { dir: dest, version: v.version };
}

function send(s) {
  updStatus = s;
  if (win && !win.isDestroyed()) win.webContents.send('upd', status());
}
function status() { return { ...updStatus, current: code ? code.version : '', shell: app.getVersion(), justUpdated }; }

let busy = false;
async function checkForUpdate(applyNow) {
  if (busy) return; busy = true;
  try {
    send({ state: 'checking' });
    const rv = await withTimeout(remoteVersion(), 8000);
    const have = pending ? pending.version : code.version;
    if (cmp(rv.version, have) <= 0) { send(pending ? { state: 'ready', version: pending.version } : { state: 'latest' }); return; }
    if (!shellOk(rv)) { send({ state: 'shell', version: rv.version }); return; }
    send({ state: 'downloading', version: rv.version, percent: 0 });
    const got = await withTimeout(downloadCode(pct => send({ state: 'downloading', version: rv.version, percent: pct })), 120000);
    log('Descargada la versión ' + got.version);
    if (applyNow && !loaded) { justUpdated = { from: code.version, to: got.version }; code = got; send({ state: 'latest' }); }
    else { pending = got; send({ state: 'ready', version: got.version }); }
  } catch (e) {
    log('Sin actualizar: ' + (e.message || e));
    send(pending ? { state: 'ready', version: pending.version } : { state: 'error', message: String(e.message || e).slice(0, 160) });
  } finally { busy = false; }
}

// ---------- Ventana ----------
function createWindow() {
  nativeTheme.themeSource = 'dark';
  const cfg = readConfig();
  const b = cfg.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1400, height: b.height || 880, x: b.x, y: b.y,
    minWidth: 980, minHeight: 640,
    backgroundColor: '#0d0e12',
    title: 'Moldes V2',
    icon: path.join(__dirname, 'app', 'icono.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  win.removeMenu();
  if (cfg.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'splash.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', () => {
    const c = readConfig();
    c.maximized = win.isMaximized();
    if (!c.maximized) c.bounds = win.getBounds();
    writeConfig(c);
  });
  win.on('closed', () => { win = null; });
}
function loadCode() {
  loaded = true;
  if (win && !win.isDestroyed()) win.loadFile(path.join(code.dir, 'index.html'));
}

ipcMain.handle('upd:status', () => status());
ipcMain.handle('upd:check', () => checkForUpdate(false));
ipcMain.handle('upd:install', () => {
  if (!pending) return;
  justUpdated = { from: code.version, to: pending.version };
  code = pending; pending = null;
  updStatus = { state: 'latest' };
  loadCode();
});
ipcMain.handle('app:version', () => code ? code.version : app.getVersion());
ipcMain.handle('app:openReleases', () => shell.openExternal(`https://github.com/${REPO}/releases/latest`));

// ---------- Archivos ----------
ipcMain.handle('file:open', async () => {
  const cfg = readConfig();
  const r = await dialog.showOpenDialog(win, {
    title: 'Abrir modelo 3D',
    defaultPath: cfg.openDir || app.getPath('documents'),
    filters: [{ name: 'Modelos 3D', extensions: ['stl', 'obj'] }],
    properties: ['openFile']
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  cfg.openDir = path.dirname(p); writeConfig(cfg);
  return { name: path.basename(p), data: fs.readFileSync(p) };
});

let lastSaved = null;
const SAFE = s => String(s).replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_');
ipcMain.handle('files:save', async (_e, { folderName, files }) => {
  const cfg = readConfig();
  const r = await dialog.showOpenDialog(win, {
    title: 'Elige la carpeta donde guardar el molde',
    defaultPath: cfg.saveDir || app.getPath('documents'),
    buttonLabel: 'Guardar aquí',
    properties: ['openDirectory', 'createDirectory']
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const parent = r.filePaths[0];
  cfg.saveDir = parent; writeConfig(cfg);
  const base = SAFE(folderName || 'molde').slice(0, 80) || 'molde';
  let dir = path.join(parent, base), n = 2;
  while (fs.existsSync(dir)) dir = path.join(parent, base + ' (' + n++ + ')');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    fs.writeFileSync(path.join(dir, SAFE(path.basename(String(f.name)))), typeof f.data === 'string' ? f.data : Buffer.from(f.data));
  }
  lastSaved = dir;
  return dir;
});
ipcMain.handle('shell:openSaved', () => { if (lastSaved) shell.openPath(lastSaved); });

// ---------- Arranque ----------
app.whenReady().then(async () => {
  code = pickCode();
  log('Moldes V2 ' + app.getVersion() + ', interfaz ' + code.version);
  createWindow();
  // Al abrir: si hay versión nueva, se descarga y se usa de una vez (máx. ~20 s; si no, se sigue en segundo plano).
  if (!process.env.MOLDES_NO_UPDATE) {
    await Promise.race([checkForUpdate(true), new Promise(r => setTimeout(r, 20000))]);
  } else send({ state: 'dev' });
  loadCode();
  setInterval(() => checkForUpdate(false), 30 * 60 * 1000);
});
app.on('window-all-closed', () => app.quit());
