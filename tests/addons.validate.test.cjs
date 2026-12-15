const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
dom.window.eval(fs.readFileSync(__dirname + '/../addons.js', 'utf8'));
const v = dom.window.Addons.validate;
const good = { schema: 1, id: 'good-one', name: 'Good', version: '1.0.0', type: 'weapon', target: 'rifle', changes: { damage: 20 } };
const tests = [
  ['valid weapon addon is accepted', () => assert.ok(v(good).ok)],
  ['valid hud addon is accepted', () => assert.ok(v({ schema: 1, id: 'hud-one', name: 'H', version: '1.2.3', type: 'hud', target: 'hud', changes: { accentColor: '#ff0000' } }).ok)],
  ['unknown top-level field is rejected (no code, no URLs)', () => assert.ok(!v({ ...good, script: 'alert(1)' }).ok)],
  ['unknown weapon change is rejected', () => assert.ok(!v({ ...good, changes: { damage: 20, run: 1 } }).ok)],
  ['out-of-range damage is rejected', () => assert.ok(!v({ ...good, changes: { damage: 9999 } }).ok)],
  ['non-number damage is rejected', () => assert.ok(!v({ ...good, changes: { damage: '20' } }).ok)],
  ['bad id (uppercase / spaces) is rejected', () => assert.ok(!v({ ...good, id: 'Bad Id' }).ok)],
  ['bad version is rejected', () => assert.ok(!v({ ...good, version: 'v1' }).ok)],
  ['unknown weapon target is rejected', () => assert.ok(!v({ ...good, target: 'laser-cannon' }).ok)],
  ['hud colour must be #rrggbb', () => assert.ok(!v({ schema: 1, id: 'hud-two', name: 'H', version: '1.0.0', type: 'hud', target: 'hud', changes: { accentColor: 'red' } }).ok)],
  ['empty changes is rejected', () => assert.ok(!v({ ...good, changes: {} }).ok)],
  ['wrong schema number is rejected', () => assert.ok(!v({ ...good, schema: 2 }).ok)],
  ['null / array / string input is rejected', () => { assert.ok(!v(null).ok); assert.ok(!v([]).ok); assert.ok(!v('x').ok); }],
  ['auto must be boolean', () => assert.ok(!v({ ...good, changes: { auto: 1 } }).ok)],
];
let failed = 0;
for (const [n, f] of tests) { try { f(); console.log('ok   -', n); } catch (e) { failed++; console.log('FAIL -', n, e.message.split('\n')[0]); } }
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
