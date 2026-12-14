const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const src = fs.readFileSync('../mp.js', 'utf8');

function makeWindow(opts = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://game.example/' });
  const w = dom.window;
  const sent = [];
  const fakeParent = { postMessage: (msg, origin) => sent.push({ msg, origin }) };
  Object.defineProperty(w, 'parent', { value: opts.standalone ? w : fakeParent, configurable: true });
  const timers = [];
  w.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  w.clearTimeout = () => {};
  w.eval(src);
  return { w, sent, timers, fakeParent };
}
function deliver(w, data, source) {
  w.dispatchEvent(new w.MessageEvent('message', { data, source }));
}
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('outside Fuzz: rejects with a clear message and sends nothing', async () => {
  const { w, sent } = makeWindow({ standalone: true });
  await assert.rejects(w.MP._request('rooms:list'), /faqat Fuzz ichida/);
  assert.strictEqual(sent.length, 0);
});
t('inside Fuzz but signed out: rejects, nothing sent', async () => {
  const { w, sent } = makeWindow();
  await assert.rejects(w.MP._request('rooms:list'), /akkauntiga kiring/);
  assert.strictEqual(sent.length, 0);
});
t('identity from Fuzz enables requests', async () => {
  const { w, sent, fakeParent } = makeWindow();
  deliver(w, { type: 'fuzz:identity', profile: { id: 'u1', nickname: 'Tom' } }, fakeParent);
  const p = w.MP._request('rooms:list');
  // identity also makes the lobby auto-refresh (one rooms:list); count only our request
  assert.strictEqual(sent.filter((x) => x.msg.action === 'rooms:list').length, 2);
  p.catch(() => {});
});
t('request carries only type/requestId/action/roomId (no token, userId, telegram id)', async () => {
  const { w, sent, fakeParent } = makeWindow();
  deliver(w, { type: 'fuzz:identity', profile: { id: 'u1', nickname: 'Tom' } }, fakeParent);
  w.MP._request('rooms:join', { roomId: 'room-1', userId: 'EVIL', token: 'x' }).catch(() => {});
  const m = sent.find((x) => x.msg.action === 'rooms:join').msg;
  assert.deepStrictEqual(Object.keys(m).sort(), ['action', 'requestId', 'roomId', 'type']);
  assert.strictEqual(m.roomId, 'room-1');
  assert.strictEqual(m.type, 'fuzz:multiplayer:request');
});
t('successful response resolves only the matching request', async () => {
  const { w, sent, fakeParent } = makeWindow();
  deliver(w, { type: 'fuzz:identity', profile: { id: 'u1', nickname: 'Tom' } }, fakeParent);
  const p = w.MP._request('rooms:list');
  const id = sent[sent.length - 1].msg.requestId;
  deliver(w, { type: 'fuzz:multiplayer:response', requestId: 'someone-else', success: true, data: { rooms: [] } }, fakeParent);
  deliver(w, { type: 'fuzz:multiplayer:response', requestId: id, success: true, data: { rooms: [{ id: 'r1' }] } }, fakeParent);
  assert.deepStrictEqual(await p, { rooms: [{ id: 'r1' }] });
});
t('error response rejects with the server message', async () => {
  const { w, sent, fakeParent } = makeWindow();
  deliver(w, { type: 'fuzz:identity', profile: { id: 'u1', nickname: 'Tom' } }, fakeParent);
  const p = w.MP._request('rooms:create');
  deliver(w, { type: 'fuzz:multiplayer:response', requestId: sent[sent.length - 1].msg.requestId, success: false, error: 'Xona to‘la' }, fakeParent);
  await assert.rejects(p, /Xona to‘la/);
});
t('no answer from Fuzz: 15s timeout rejects', async () => {
  const { w, sent, fakeParent, timers } = makeWindow();
  deliver(w, { type: 'fuzz:identity', profile: { id: 'u1', nickname: 'Tom' } }, fakeParent);
  const p = w.MP._request('rooms:list');
  const timeout = timers.filter((x) => x.ms === 15000).pop();
  assert.ok(timeout, 'a 15s timeout must be scheduled');
  timeout.fn();
  await assert.rejects(p, /javob bermadi/);
  assert.strictEqual(sent.filter((x) => x.msg.action === 'rooms:list').length, 2);
});
t('message from a non-parent source is ignored (identity cannot be spoofed)', async () => {
  const { w, sent } = makeWindow();
  deliver(w, { type: 'fuzz:identity', profile: { id: 'attacker', nickname: 'X' } }, { postMessage() {} });
  await assert.rejects(w.MP._request('rooms:list'), /akkauntiga kiring/);
  assert.strictEqual(sent.length, 0);
});
t('garbage and non-object messages do not throw', async () => {
  const { w, fakeParent } = makeWindow();
  deliver(w, null, fakeParent); deliver(w, 'hello', fakeParent);
  deliver(w, { type: 'fuzz:multiplayer:response', requestId: 42 }, fakeParent);
  w.MP._handleMessage('{not json'); w.MP._handleMessage('[1,2]'); w.MP._handleMessage(JSON.stringify({ type: 'unknown' }));
});
let finished = 0;
process.on('exit', (code) => { if (finished < tests.length) { console.log('FAIL - test run did not finish (pending promise)'); process.exitCode = 1; } });
(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); finished++; console.log('ok   -', name); }
    catch (e) { failed++; finished++; console.log('FAIL -', name, '\n    ', e.message); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
