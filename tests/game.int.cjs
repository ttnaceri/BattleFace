const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const DIR = '../';
const html = fs.readFileSync(DIR + 'index.html', 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const sent = [];
const parent = { postMessage: (m) => sent.push(m) };
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://game.example/',
  beforeParse(w) {
    const ctx2 = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({})), set: (t, k, v) => { t[k] = v; return true } });
    w.HTMLCanvasElement.prototype.getContext = function () { return ctx2 };
    w.requestAnimationFrame = () => 1;
    w.innerWidth = 1280; w.innerHeight = 720;
    Object.defineProperty(w, 'parent', { value: parent, configurable: true });
  },
});
const w = dom.window;
// Load scripts as real <script> elements so top-level let/const are shared globals (as in a browser).
function loadScript(text) { const el = w.document.createElement('script'); el.textContent = text; w.document.body.appendChild(el); }
loadScript(fs.readFileSync('../three.min.js', 'utf8'));
loadScript('THREE.WebGLRenderer = class { constructor(){ this.domElement = document.createElement("canvas") } setSize(){} setPixelRatio(){} render(){} };');
loadScript(fs.readFileSync(DIR + 'models.js', 'utf8'));
loadScript(fs.readFileSync(DIR + 'game.js', 'utf8'));
loadScript(fs.readFileSync(DIR + 'mp.js', 'utf8'));
const MP = w.MP;
const run = (c) => w.eval(c);
const tests = [];
const t = (n, f) => tests.push([n, f]);

t('game + mp load together; menu has MULTIPLAYER entry; lobby opens', () => {
  assert.ok(MP && typeof MP.frame === 'function');
  const labels = [...w.document.querySelectorAll('#mmb button')].map((b) => b.textContent);
  assert.ok(labels.includes('PLAY') && labels.includes('MULTIPLAYER'), labels.join(','));
  MP.lobby();
  assert.strictEqual(w.document.getElementById('mpPanel').style.display, 'flex');
});

t('offline (not signed in): lobby says so and buttons are disabled', () => {
  const s = w.document.getElementById('mpStatus').textContent;
  assert.ok(/akkauntiga kiring/.test(s), s);
  const dis = [...w.document.querySelectorAll('#mpActions button')].filter((b) => b.textContent !== 'LEAVE').every((b) => b.disabled);
  assert.ok(dis);
});

t('signed in via Fuzz identity: buttons enabled; lobby requests rooms:list with no secrets', () => {
  w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'fuzz:identity', profile: { id: 'u1', nickname: 'Tom' } }, source: parent }));
  const enabled = [...w.document.querySelectorAll('#mpActions button')].filter((b) => b.textContent !== 'LEAVE').every((b) => !b.disabled);
  assert.ok(enabled);
  const req = sent.find((m) => m.action === 'rooms:list');
  assert.ok(req && req.type === 'fuzz:multiplayer:request');
  assert.deepStrictEqual(Object.keys(req).sort(), ['action', 'requestId', 'type']);
});

t('snapshot starts the arena match with the remote player visible', () => {
  MP.myId = 'u1'; MP.profile = { id: 'u1', nickname: 'Tom' };
  MP._handleMessage(JSON.stringify({
    type: 'snapshot',
    room: { id: 'r1', code: 'ABC123', maxPlayers: 32, status: 'waiting', players: [{ id: 'u1', name: 'Tom', online: true }, { id: 'u2', name: 'James', online: true }] },
    positions: { u2: { x: 10, y: 0, z: 5 } },
  }));
  assert.strictEqual(MP.active, true);
  assert.ok(MP.remotes.u2, 'remote u2 created');
  assert.ok(!MP.remotes.u1, 'own id not duplicated as remote');
  assert.strictEqual(run('state'), 'play');
  assert.ok(MP.remotes.u2.group.parent, 'remote is attached to the 3D world');
  assert.strictEqual(w.document.getElementById('mpPanel').style.display, 'none');
});

t('frame(): remote moves toward target and its name label is shown', () => {
  MP.frame(0.016, 1000);
  for (let i = 0; i < 120; i++) MP.frame(0.016, 1000 + i * 16);
  const r = MP.remotes.u2;
  assert.ok(Math.abs(r.group.position.x - 10) < 0.5 && Math.abs(r.group.position.z - 5) < 0.5, JSON.stringify(r.group.position));
  assert.strictEqual(r.label.textContent, 'James');
  assert.ok(/5ab0ff|90, 176, 255/i.test(r.label.style.color), 'friend label must be blue, got ' + r.label.style.color);
});

t('remote position update moves the player; player_left hides them', () => {
  MP._handleMessage(JSON.stringify({ type: 'position', playerId: 'u2', position: { x: -40, y: 0, z: 30 } }));
  for (let i = 0; i < 200; i++) MP.frame(0.016, 5000 + i * 16);
  assert.ok(Math.abs(MP.remotes.u2.group.position.x + 40) < 0.5);
  MP._handleMessage(JSON.stringify({ type: 'player_left', player: { id: 'u2', name: 'James', online: false } }));
  assert.strictEqual(MP.remotes.u2.group.visible, false);
  assert.strictEqual(MP.remotes.u2.label.style.display, 'none');
});

t('remote state (yaw/alive) is applied', () => {
  MP._handleMessage(JSON.stringify({ type: 'player_joined', player: { id: 'u2', name: 'James', online: true } }));
  MP._handleMessage(JSON.stringify({ type: 'state', playerId: 'u2', payload: { yaw: 1.2, alive: true } }));
  assert.ok(Math.abs(MP.remotes.u2.yaw - 1.2) < 1e-9);
  assert.strictEqual(MP.remotes.u2.group.visible, true);
  MP._handleMessage(JSON.stringify({ type: 'state', playerId: 'u2', payload: { alive: false } }));
  assert.strictEqual(MP.remotes.u2.group.visible, false);
});

t('death in multiplayer respawns after 3s (no mission rewind, no K.I.A. screen)', async () => {
  run('P.hp=40');
  try { w.die(); } catch (e) { throw new Error('die() threw: ' + e.stack.split('\n').slice(0,3).join(' | ')); }
  assert.strictEqual(run('state'), 'respawn', 'state must switch to respawn');
  assert.notStrictEqual(w.document.getElementById('ov').style.display, 'flex', 'K.I.A. overlay must not appear');
  console.log('  post die: state', run('state'), 'dying', MP.dying);
  await new Promise((r) => setTimeout(r, 3300));
  console.log('  after wait: state', run('state'), 'P?', run('typeof P'));
  assert.strictEqual(run('state'), 'play');
  assert.strictEqual(run('P.hp'), 100);
});

t('positions are sent at most every 100ms while playing (rate limit safe)', () => {
  const wsSent = [];
  MP.ws = { readyState: 1, send: (s) => wsSent.push(JSON.parse(s)), close() {} };
  for (let i = 0; i < 50; i++) MP.frame(0.016, 20000 + i * 16);
  const pos = wsSent.filter((m) => m.type === 'position').length;
  const st = wsSent.filter((m) => m.type === 'state').length;
  assert.ok(pos >= 6 && pos <= 10, 'position count ' + pos);
  assert.ok(st >= 1 && st <= 4, 'state count ' + st);
  MP.ws = null;
});

t('leave: closes socket, sends rooms:leave, clears remotes, returns to lobby', () => {
  MP.roomId = 'r1';
    const before = sent.length;
  MP.leave(false);
  assert.strictEqual(MP.active, false);
  assert.strictEqual(Object.keys(MP.remotes).length, 0);
  assert.ok(sent.slice(before).some((m) => m.action === 'rooms:leave'));
});

(async () => {
  let failed = 0;
  for (const [n, f] of tests) {
    try { await f(); console.log('ok   -', n); }
    catch (e) { failed++; console.log('FAIL -', n, '\n    ', e.message.split('\n')[0]); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
