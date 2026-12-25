// Opens the real app in an empty profile and tries what the shell adds: address, permissions, sound, updates, and going back from a broken update.
//   node tools/test.mjs [path to a built app]    Without a path it runs from this folder. Needs Playwright.
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http'; import crypto from 'crypto'; import { spawn } from 'child_process'; import { createRequire } from 'module';
const need = createRequire(import.meta.url); let pw; for (const at of ['playwright-core', 'playwright', '/opt/node22/lib/node_modules/playwright']) try { pw = need(at); break; } catch { }
const root = path.join(import.meta.dirname, '..'), exe = process.argv[2], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'osun-desk-')), wait = ms => new Promise(r => setTimeout(r, ms));
let failed = 0; const is = (n, ok, more = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, more); if (!ok) failed++; };
const live = path.join(tmp, 'live'); fs.mkdirSync(live); const page = fs.readFileSync(path.join(root, 'page/index.html'), 'utf8'), own = JSON.parse(fs.readFileSync(path.join(root, 'page/version.json'), 'utf8')).version;
const up = (v, html, extra = {}) => { fs.writeFileSync(path.join(live, 'index.html'), html); fs.writeFileSync(path.join(live, 'version.json'), JSON.stringify({ version: v, minShell: '1.0.0', sha256: crypto.createHash('sha256').update(html).digest('hex'), notes: 'Test', ...extra })); };
const srv = http.createServer((q, a) => { try { a.end(fs.readFileSync(path.join(live, path.basename(q.url)))); } catch { a.statusCode = 404; a.end(); } }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
const [ma] = own.split('.').map(Number), V = n => `${ma}.99.${n}`; const from = srv.address().port; let port = 9300 + (process.pid % 500);
async function run() {
  const P = ++port, args = [...(exe ? [] : [root]), `--user-data-dir=${path.join(tmp, 'me')}`, `--remote-debugging-port=${P}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(process.env.EXTRA || '').split(' ').filter(Boolean)];
  const c = spawn(exe || need('electron'), args, { env: { ...process.env, OSUN_UPDATES: `http://127.0.0.1:${from}/` }, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; c.stdout.on('data', d => log += d); c.stderr.on('data', d => log += d); const gone = new Promise(r => c.on('exit', r));
  let b; for (let i = 0; i < 80 && !b; i++) { await wait(500); b = await pw.chromium.connectOverCDP(`http://127.0.0.1:${P}`).catch(() => null); } if (!b) { console.log(log.slice(-3000)); throw new Error('the app did not open'); }
  let p; for (let i = 0; i < 40 && !p; i++) { p = b.contexts()[0].pages().find(x => x.url().startsWith('osun:')); await wait(250); }
  await p.waitForFunction(() => window.OSUN && OSUN.D.A.a, null, { timeout: 60000 });
  return { p, log: () => log, close: async () => { await p.evaluate(() => { for (const x of 'ABCD') if (OSUN.D[x]?.play) OSUN.play(x); }).catch(() => { }); await p.evaluate(() => { setTimeout(() => window.close(), 50); }).catch(() => { }); await Promise.race([gone, wait(6000)]); await b.close().catch(() => { }); if (c.exitCode === null) { console.log('(had to be stopped)'); c.kill(); } await Promise.race([gone, wait(8000)]); if (c.exitCode === null) c.kill('SIGKILL'); await wait(500); } };
}
const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = await f().catch(() => 0); if (v) return v; await wait(300); } return false; };
const ver = p => p.evaluate(() => osunDesktop.state());
try {
  up(own, page); let a = await run();
  is('opens its own version', (await ver(a.p)).version === own);
  const f = await a.p.evaluate(async () => { await document.fonts.ready; const q = async n => (await navigator.permissions.query({ name: n }).catch(() => ({}))).state; return { url: location.href, safe: isSecureContext, node: typeof require, inter: document.fonts.check('16px Inter') && [...document.fonts].some(x => /Inter/.test(x.family) && x.status === 'loaded'), midi: await q('midi'), midiOk: await navigator.requestMIDIAccess().then(() => 'ok', e => e.message), cam: await q('camera'), geo: await q('geolocation'), pick: typeof showDirectoryPicker, sink: typeof AudioContext.prototype.setSinkId }; });
  is('own address, sealed off', f.url === 'osun://app/index.html' && f.safe && f.node === 'undefined'); is('letters come with the app', f.inter);
  is('boards are allowed without asking', f.midi === 'granted', f.midi + ' ' + f.midiOk); is('place is not', f.geo === 'denied', f.geo); is('folders and sound outputs can be chosen', f.pick === 'function' && f.sink === 'function');
  await a.p.evaluate(() => OSUN.play('A')); await wait(1500); const x = await a.p.evaluate(() => OSUN.pos('A')); await wait(1000); is('a song plays without a click first', await a.p.evaluate(() => OSUN.pos('A')) > x + .7);
  await a.p.evaluate(() => OSUN.play('A'));
  await a.p.evaluate(() => { localStorage.test = 'kept'; });
  is('says when it has the newest', !(await a.p.evaluate(() => osunDesktop.check())).ready);
  const hi = await a.p.$('dialog[open]'); if (hi) { if (process.env.SHOT) await a.p.screenshot({ path: process.env.SHOT + '.first.png' }); await a.p.keyboard.press('Escape'); } await a.p.click('#gear'); await a.p.click('[data-sc=care]'); const say = () => a.p.textContent('#vern'); is('settings show the version', (await say()).includes(own), await say());
  if (process.env.SHOT) await a.p.screenshot({ path: process.env.SHOT });
  up(V(1), page.replace('<title>', '<title>NEW ')); fs.appendFileSync(path.join(live, 'index.html'), 'x'); const half = await a.p.evaluate(() => osunDesktop.check()); is('a damaged download is refused', !half.ready && !!half.error, half.error);
  up(V(1), page.replace('<title>', '<title>NEW '), { minShell: '99.0.0' }); const s9 = await a.p.evaluate(() => osunDesktop.check()); is('a page for a newer shell waits', !s9.ready && s9.old);
  up(V(1), page.replace('<title>', '<title>NEW ')); await a.p.click('[data-do=upd]'); is('the button finds the update', await until(async () => (await say()).includes(V(1))), await say()); is('nothing changes under your hands', (await ver(a.p)).version === own);
  await a.p.click('[data-do=upd]'); is('Restart now opens it', await until(async () => (await ver(a.p)).version === V(1) && a.p.evaluate(() => !!window.OSUN && document.title !== '' && localStorage.test === 'kept'))); await wait(1500); await a.close();
  a = await run(); is('still the new one after closing', (await ver(a.p)).version === V(1)); is('library and settings stayed', await a.p.evaluate(() => localStorage.test) === 'kept');
  up(V(2), page.replace(/window\.OSUN ?= ?\{/, 'throw 1;window.OSUN={')); await a.p.evaluate(() => osunDesktop.check()); await a.p.evaluate(() => osunDesktop.apply()).catch(() => { });
  is('a broken update goes back to the last good one', await until(async () => (await ver(a.p)).version === V(1) && a.p.evaluate(() => !!window.OSUN), 50000)); is('and is not taken again', !(await a.p.evaluate(() => osunDesktop.check())).ready); await wait(1000); await a.close();
  srv.close(); srv.closeAllConnections(); a = await run(); is('opens without internet', (await ver(a.p)).version === V(1)); is('and says so when asked', !!(await a.p.evaluate(() => osunDesktop.check())).error);
  is('no other page can take its place', await a.p.evaluate(() => { location.href = 'https://example.com/'; return new Promise(r => setTimeout(() => r(location.href), 500)); }) === 'osun://app/index.html'); await a.close();
} catch (e) { failed++; console.error(e); } finally { srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(failed ? failed + ' failed' : 'all good'); process.exit(failed ? 1 : 0);
