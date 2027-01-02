'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyEffect } = require('../.claude/routing/formal/effects.cjs');
test('effetti noti e ignoti sono classificati per capacità', () => {
  for (const [kind, names] of Object.entries({ read: ['Read', 'Glob', 'Grep'], edit: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'], shell: ['Bash', 'PowerShell'], test: ['host.test'], patch: ['host.apply'], commit: ['host.commit'], deploy: ['host.deploy'], unknown: ['not-known', '', '__proto__'] })) {
    for (const name of names) assert.deepEqual(classifyEffect(name), { kind, protected: kind !== 'read' });
  }
});

test('effetti protetti richiedono policy valida e verificatore; lettura resta disponibile', () => {
  const { assertEffect } = require('../.claude/routing/formal/effects.cjs');
  for (const policy of [null, { canWrite: false }, { canWrite: false, effective: { mode: 'observe' } }, { canWrite: false, effective: { mode: 'off' } }]) {
    assert.doesNotThrow(() => assertEffect(policy, null, 'Read'));
    assert.throws(() => assertEffect(policy, null, 'Write'), { code: 'FV_WRITE_POLICY' });
    assert.throws(() => assertEffect(policy, null, 'Bash'), { code: 'FV_WRITE_POLICY' });
    assert.throws(() => assertEffect(policy, null, 'unknown'), { code: 'FV_WRITE_POLICY' });
  }
  assert.throws(() => assertEffect({ canWrite: true }, { code: 'FV_Z3_MISSING' }, 'Write'), { code: 'FV_WRITE_VERIFIER' });
  assert.doesNotThrow(() => assertEffect({ canWrite: true }, { file: '/trusted/z3' }, 'Write'));
});

test('authorize si arresta prima della prenotazione quando la policy nega', t => {
  const effects = require('../.claude/routing/formal/effects.cjs');
  const budget = require('../.claude/routing/formal/budget.cjs');
  const delivery = require('../.claude/routing/delivery.cjs');
  let reservations = 0;
  t.mock.method(effects, 'ensureEffect', () => { throw Object.assign(Error('no'), { code: 'FV_WRITE_POLICY' }); });
  t.mock.method(budget, 'guarded', () => { reservations++; });
  assert.throws(() => delivery.authorize('/inesistente', 'id', {}), { code: 'FV_WRITE_POLICY' });
  assert.equal(reservations, 0);
});

test('worker in degrado non avvia modifiche o shell', t => {
  const effects = require('../.claude/routing/formal/effects.cjs');
  const state = require('../.claude/routing/state.cjs');
  const { enforceWorker } = require('../.claude/routing/delivery.cjs');
  let effectsBegun = 0;
  t.mock.method(effects, 'ensureEffect', () => { throw Object.assign(Error('no'), { code: 'FV_WRITE_POLICY' }); });
  t.mock.method(state, 'begin', () => { effectsBegun++; });
  for (const tool_name of ['Write', 'Bash', 'unknown']) assert.throws(() => enforceWorker('/inesistente', { agent_id: 'a', tool_name }), { code: 'FV_WRITE_POLICY' });
  assert.doesNotThrow(() => enforceWorker('/inesistente', { agent_id: 'a', tool_name: 'Read' }));
  assert.equal(effectsBegun, 0);
});

test('off e observe non prenotano quote né iniziano effetti protetti', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { installPolicy } = require('../.claude/routing/formal/config.cjs');
  const budget = require('../.claude/routing/formal/budget.cjs');
  const state = require('../.claude/routing/state.cjs');
  const delivery = require('../.claude/routing/delivery.cjs');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'effects-policy-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'project'), home = path.join(base, 'home');
  fs.mkdirSync(root); fs.mkdirSync(path.join(home, '.caronte/formal'), { recursive: true });
  t.mock.method(os, 'userInfo', () => ({ homedir: home }));
  let reservations = 0, begun = 0;
  t.mock.method(budget, 'guarded', () => { reservations++; });
  t.mock.method(state, 'begin', () => { begun++; });
  for (const mode of ['off', 'observe']) {
    fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ ...installPolicy(), mode }));
    assert.throws(() => delivery.authorize(root, 'id', {}), { code: 'FV_WRITE_POLICY' });
    for (const tool_name of ['Write', 'Bash']) assert.throws(() => delivery.enforceWorker(root, { agent_id: 'a', tool_name }), { code: 'FV_WRITE_POLICY' });
  }
  assert.equal(reservations, 0); assert.equal(begun, 0);
});

test('la diagnosi degradata ammette solo i tre strumenti di lettura verificati', () => {
  const { assertEffect } = require('../.claude/routing/formal/effects.cjs');
  for (const name of ['Read', 'Grep', 'Glob']) assert.doesNotThrow(() => assertEffect({ canWrite: false }, null, name));
  for (const name of ['Bash', 'PowerShell', 'host.test', 'host.apply', 'Write', 'WebFetch', 'Skill']) assert.throws(() => assertEffect({ canWrite: false }, null, name), { code: 'FV_WRITE_POLICY' });
});
