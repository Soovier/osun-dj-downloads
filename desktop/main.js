// OSUN DJ as an app of its own, for Windows and Mac.
// This file is the shell: a window, permissions and updates. The app itself is one page, page/index.html.
// Pages are updated on their own (updates.js). The shell updates itself on Windows (electron-updater).
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell, systemPreferences } = require('electron');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const { Pages } = require('./updates.js');

const ROOT = path.join(__dirname, '..'), HOME = 'osun://app/index.html', MAC = process.platform === 'darwin';
// the page keeps songs, cues and settings under this address. Never change it, or everybody starts with an empty library
protocol.registerSchemesAsPrivileged([{ scheme: 'osun', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
app.setAppUserModelId('com.osundj.app');

let win, pages, shellReady = '';
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
}
app.on('window-all-closed', () => app.quit());

/* ---------- what the page may use: only the page itself, and only these ---------- */
const MAY = new Set(['media', 'midi', 'midiSysex', 'fileSystem', 'persistent-storage', 'speaker-selection', 'screen-wake-lock', 'fullscreen', 'clipboard-sanitized-write', 'window-management']);
const ours = u => { try { const x = new URL(u); return x.protocol === 'osun:' && x.host === 'app'; } catch { return false; } };
function permissions() {
  const s = session.defaultSession;
  s.setPermissionCheckHandler((wc, what, from) => MAY.has(what) && ours(from));
  s.setPermissionRequestHandler(async (wc, what, done, d) => {
    if (!MAY.has(what) || !ours(d.requestingUrl || wc.getURL())) return done(false);
    if (what === 'media') { if (d.mediaTypes?.includes('video')) return done(false); if (MAC) return done(await systemPreferences.askForMediaAccess('microphone')); }
    done(true);
  });
}

const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2' };
function serve() {
  protocol.handle('osun', async q => {
    const u = new URL(q.url); if (u.host !== 'app') return new Response('', { status: 404 });
    if (u.pathname === '/' || u.pathname === '/index.html') return new Response(pages.html(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    const m = /^\/fonts\/([\w-]+(\.css|\.woff2))$/.exec(u.pathname); if (!m) return new Response('', { status: 404 });
    return new Response(await fs.promises.readFile(path.join(__dirname, 'fonts', m[1])), { headers: { 'content-type': TYPES[m[2]], 'access-control-allow-origin': '*' } });
  });
}

/* ---------- the window ---------- */
const placeFile = () => path.join(app.getPath('userData'), 'window.json');
function place() {
  let p = {}; try { p = JSON.parse(fs.readFileSync(placeFile(), 'utf8')); } catch { }
  const { screen } = require('electron'), seen = p.x != null && screen.getAllDisplays().some(({ workArea: a }) => p.x < a.x + a.width - 80 && p.x + p.width > a.x + 80 && p.y >= a.y - 10 && p.y < a.y + a.height - 60);
  return { box: { width: p.width || 1440, height: p.height || 900, ...(seen ? { x: p.x, y: p.y } : {}) }, max: p.max ?? true };
}
function keepPlace() { if (win.isMinimized() || win.isFullScreen()) return; try { fs.writeFileSync(placeFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch { } }

function makeWindow() {
  const { box, max } = place();
  win = new BrowserWindow({
    ...box, minWidth: 900, minHeight: 560, show: false, title: 'OSUN DJ', backgroundColor: '#101216', icon: path.join(__dirname, 'icon.png'),
    // music must go on when the window is hidden, and the app must sound without a click first
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false }
  });
  if (max) win.maximize();
  win.once('ready-to-show', () => win.show()); win.on('close', keepPlace); win.on('closed', () => { win = null; });
  const wc = win.webContents;
  // links open in the person's own browser, and nothing else may take the place of the app
  wc.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (url !== HOME) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  wc.on('will-attach-webview', e => e.preventDefault());
  wc.on('will-prevent-unload', e => {
    const n = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Keep playing', 'Stop and close'], defaultId: 0, cancelId: 0, title: 'OSUN DJ', message: 'A song is still playing.', detail: 'Closing now stops the music.' });
    if (n === 1) e.preventDefault(); // here this means: leave the page anyway
  });
  wc.on('render-process-gone', (e, d) => { if (d.reason !== 'clean-exit') { console.error('page stopped:', d.reason); open(); } });
  if (!MAC) wc.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  open();
}

/* opens the newest page. A page that came as an update and does not start is dropped for the last one that did */
let opening = 0, failures = 0;
async function open() {
  if (!win || failures > 4) return; const me = ++opening, wc = win.webContents, v = pages.now.version; pages.trying();
  await wc.loadURL(HOME).catch(() => { });
  for (let i = 0; i < 60; i++) {
    if (me !== opening || !win) return;
    const s = await wc.executeJavaScript(`window.OSUN ? 'ok' : document.querySelector('#rescue') ? 'no' : ''`).catch(() => '');
    if (s === 'ok') { failures = 0; return pages.good(); } if (s === 'no') break;
    await new Promise(r => setTimeout(r, 500));
  }
  if (me !== opening || !win) return; failures++;
  if (pages.drop(v)) { console.error('version', v, 'did not start, going back to', pages.now.version); open(); }
}

/* ---------- updates ---------- */
const tell = () => win?.webContents.send('osun:update', state());
const state = () => ({ version: pages.now.version, shell: app.getVersion(), ready: pages.next?.version || '', shellReady, notes: pages.next?.notes || '', old: pages.tooOld });
let shellUp;
async function check() {
  const had = pages.next?.version; let error = '';
  try { await pages.check(); } catch (e) { error = String(e?.message || e); console.error('update check:', error); }
  // the shell is a big download, so it waits while music plays
  if (shellUp && !shellReady && !win?.webContents.isCurrentlyAudible()) shellUp.checkForUpdates().catch(e => console.error('shell update check:', e?.message));
  if (pages.next?.version !== had) tell();
  return { ...state(), error };
}
function shellUpdates() {
  if (process.platform !== 'win32' || !app.isPackaged) return; // on a Mac this needs an Apple developer signature
  shellUp = require('electron-updater').autoUpdater; shellUp.autoDownload = true; shellUp.autoInstallOnAppQuit = true;
  shellUp.on('error', () => { }); shellUp.on('update-downloaded', i => { shellReady = i.version; tell(); });
}

function start() {
  // a test may bring its own address, but only one on this same computer
  const t = process.env.OSUN_UPDATES, local = /^http:\/\/127\.0\.0\.1:\d+\/$/.test(t || '') ? t : '';
  pages = new Pages({ bundled: path.join(ROOT, 'page'), store: path.join(app.getPath('userData'), 'page'), from: local || require('../package.json').osun.updates, shell: app.getVersion(), fetch: (u, o) => net.fetch(u, o) });
  permissions(); serve(); shellUpdates();
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }] }]) : null);
  const only = f => (e, ...a) => { if (!ours(e.senderFrame?.url)) throw new Error('not allowed'); return f(...a); };
  ipcMain.handle('osun:state', only(state)); ipcMain.handle('osun:check', only(check));
  // the page asks first whether music is playing: leaving it goes through will-prevent-unload above
  ipcMain.handle('osun:apply', only(() => { if (shellReady) shellUp.quitAndInstall(true, true); else if (pages.take()) open(); }));
  makeWindow();
  setTimeout(check, local ? 1500 : 8000); setInterval(check, 4 * 36e5);
}
