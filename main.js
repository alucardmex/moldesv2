// Moldes V2 - proceso principal: ventana, archivos y actualizaciones desde GitHub.
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* sin updater en desarrollo */ }

let win = null;
let updStatus = { state: 'checking' };
const CONFIG = () => path.join(app.getPath('userData'), 'config.json');

function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG(), 'utf8')); } catch (e) { return {}; } }
function writeConfig(c) { try { fs.writeFileSync(CONFIG(), JSON.stringify(c, null, 2)); } catch (e) {} }

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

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
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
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

// ---------- Actualizaciones (GitHub Releases de alucardmex/moldesv2) ----------
function send(s) {
  updStatus = { ...s, current: app.getVersion() };
  if (win) win.webContents.send('upd', updStatus);
}
function notesText(n) {
  if (!n) return '';
  if (Array.isArray(n)) n = n.map(x => x.note || '').join('\n');
  return String(n).replace(/<[^>]+>/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
}
function setupUpdates() {
  if (!app.isPackaged || !autoUpdater) { send({ state: 'dev' }); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }));
  autoUpdater.on('update-available', i => send({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', p => send({ state: 'downloading', version: updStatus.version, percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-not-available', () => send({ state: 'latest' }));
  autoUpdater.on('update-downloaded', i => send({ state: 'ready', version: i.version, notes: notesText(i.releaseNotes) }));
  autoUpdater.on('error', e => send({ state: 'error', message: String((e && e.message) || e).split('\n')[0].slice(0, 160) }));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 30 * 60 * 1000);
}
ipcMain.handle('upd:status', () => ({ ...updStatus, current: app.getVersion() }));
ipcMain.handle('upd:check', () => { if (autoUpdater && app.isPackaged) autoUpdater.checkForUpdates().catch(() => {}); });
ipcMain.handle('upd:install', () => { if (autoUpdater && updStatus.state === 'ready') autoUpdater.quitAndInstall(true, true); });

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
  const base = String(folderName || 'molde').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').slice(0, 80) || 'molde';
  let dir = path.join(parent, base), n = 2;
  while (fs.existsSync(dir)) dir = path.join(parent, base + ' (' + n++ + ')');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    const name = path.basename(String(f.name)).replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_');
    fs.writeFileSync(path.join(dir, name), typeof f.data === 'string' ? f.data : Buffer.from(f.data));
  }
  lastSaved = dir;
  return dir;
});
ipcMain.handle('shell:openSaved', () => { if (lastSaved) shell.openPath(lastSaved); });
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:openRepo', () => shell.openExternal('https://github.com/alucardmex/moldesv2/releases'));

app.whenReady().then(() => {
  createWindow();
  setupUpdates();
});
app.on('window-all-closed', () => app.quit());
