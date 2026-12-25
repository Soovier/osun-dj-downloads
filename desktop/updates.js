// Keeps the newest page of the app on this computer.
// version.json at the update address says: { version, minShell, sha256, notes }. index.html beside it is the page.
// A page is taken only when it is newer, whole (sha256) and made for a shell this new. It is used from the next start on.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const nums = v => String(v).split('.').map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 4; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

class Pages {
  constructor(o) {
    Object.assign(this, o); fs.mkdirSync(this.store, { recursive: true });
    this.own = JSON.parse(fs.readFileSync(path.join(this.bundled, 'version.json'), 'utf8'));
    this.mem = { bad: [], tries: {} }; try { this.mem = { ...this.mem, ...JSON.parse(fs.readFileSync(path.join(this.store, 'state.json'), 'utf8')) }; } catch { }
    this.now = this.pick(); this.next = null; this.tooOld = false;
  }
  usable(m) { return /^\d+(\.\d+){1,3}$/.test(m?.version) && /^[0-9a-f]{64}$/.test(m.sha256) && !newer(m.minShell || '0', this.shell); }
  // the best page on this computer: the one that came with the app, or a newer one that was downloaded and is still whole
  pick() {
    let best = { ...this.own, file: path.join(this.bundled, 'index.html') };
    for (const n of fs.readdirSync(this.store)) {
      if (!/^\d[\d.]*\.json$/.test(n)) continue;
      try { const m = JSON.parse(fs.readFileSync(path.join(this.store, n), 'utf8')), file = path.join(this.store, m.version + '.html'); if (this.usable(m) && newer(m.version, best.version) && !this.mem.bad.includes(m.version) && sha(fs.readFileSync(file)) === m.sha256) best = { ...m, file }; } catch { }
    }
    return best;
  }
  html() { return fs.readFileSync(this.now.file); }
  save() { try { this.put('state.json', JSON.stringify(this.mem)); } catch { } }
  put(name, data) { const f = path.join(this.store, name); fs.writeFileSync(f + '.part', data); fs.renameSync(f + '.part', f); }
  isOwn() { return this.now.file.startsWith(this.bundled); }
  // counts starts that never finished, so a page that takes the whole app down is dropped too
  trying() { if (this.isOwn()) return; const v = this.now.version; if ((this.mem.tries[v] || 0) >= 2) { this.drop(v); return; } this.mem.tries[v] = (this.mem.tries[v] || 0) + 1; this.save(); }
  good() {
    this.mem.tries = {}; this.save();
    for (const n of fs.readdirSync(this.store)) { const m = /^(\d[\d.]*)\.(html|json)$/.exec(n); if (m && m[1] !== this.now.version && m[1] !== this.next?.version) fs.rmSync(path.join(this.store, n), { force: true }); }
  }
  drop(v) { if (this.isOwn() || this.now.version !== v) return false; this.mem.bad = [...this.mem.bad, v].slice(-20); this.save(); this.now = this.pick(); return true; }
  take() { if (!this.next) return false; this.now = this.pick(); this.next = null; return true; }
  check() { return this.busy ||= this.look().finally(() => { this.busy = null; }); }
  async look() {
    const get = async (n, ms) => { const r = await this.fetch(this.from + n, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`${n}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
    const m = JSON.parse((await get('version.json', 15000)).toString('utf8'));
    this.tooOld = newer(m.version, this.now.version) && newer(m.minShell || '0', this.shell);
    if (!this.usable(m) || this.mem.bad.includes(m.version) || !newer(m.version, this.next?.version || this.now.version)) return;
    const b = await get('index.html', 120000); if (sha(b) !== m.sha256) throw new Error('the new page is not whole yet');
    this.put(m.version + '.html', b); this.put(m.version + '.json', JSON.stringify(m)); this.next = m;
  }
}
module.exports = { Pages, newer, sha };
