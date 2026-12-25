// Windows only: the installed app replaces its own exe. Installs the setup in dist, points it at a made-up newer one on this computer, closes it, and looks at what is installed.
//   node tools/test-shell.mjs    after `npm run win` and `npx electron-builder --win --x64 --publish never -c.extraMetadata.version=1.0.99 -c.directories.output=dist-next`
import fs from 'fs'; import path from 'path'; import os from 'os'; import http from 'http'; import { spawn, execFileSync } from 'child_process'; import { createRequire } from 'module';
const need = createRequire(import.meta.url), pw = need('playwright-core'), root = path.join(import.meta.dirname, '..'), wait = ms => new Promise(r => setTimeout(r, ms));
const home = path.join(process.env.LOCALAPPDATA, 'Programs', 'osun-dj'), exe = path.join(home, 'OSUN DJ.exe'), next = path.join(root, 'dist-next');
const version = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`]).toString().trim();
const srv = http.createServer((q, a) => { const f = path.join(next, path.basename(decodeURIComponent(q.url.split('?')[0]))); if (!fs.existsSync(f)) { a.statusCode = 404; return a.end(); } const n = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''); if (m) { const from = +m[1], to = m[2] ? +m[2] : n - 1; a.writeHead(206, { 'content-range': `bytes ${from}-${to}/${n}`, 'content-length': to - from + 1 }); return fs.createReadStream(f, { start: from, end: to }).pipe(a); } a.writeHead(200, { 'content-length': n }); fs.createReadStream(f).pipe(a); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); console.log('before:', version());
fs.writeFileSync(path.join(home, 'resources', 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${srv.address().port}/\nupdaterCacheDirName: osun-dj-updater\n`);
const c = spawn(exe, ['--remote-debugging-port=9911', '--disable-audio-output', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'osun-shell-'))}`], { stdio: 'inherit' }), gone = new Promise(r => c.on('exit', r));
let b; for (let i = 0; i < 60 && !b; i++) { await wait(500); b = await pw.chromium.connectOverCDP('http://127.0.0.1:9911').catch(() => null); }
let p; for (let i = 0; i < 40 && !p; i++) { p = b.contexts()[0].pages().find(x => x.url().startsWith('osun:')); await wait(250); } await p.waitForFunction(() => window.OSUN && OSUN.D.A.a, null, { timeout: 60000 });
let s; for (let i = 0; i < 90; i++) { s = await p.evaluate(() => osunDesktop.check()); if (s.shellReady) break; await wait(1000); } console.log('downloaded:', s.shellReady || 'nothing');
await p.evaluate(() => { setTimeout(() => window.close(), 50); }); await gone; let v; for (let i = 0; i < 60; i++) { await wait(1000); try { v = version(); } catch { v = ''; } if (/^1\.0\.99/.test(v)) break; }
console.log('after:', v); srv.close(); srv.closeAllConnections(); process.exit(/^1\.0\.99/.test(v) ? 0 : 1);
