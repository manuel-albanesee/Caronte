'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installPolicy, validateConfig, PROTECTED_FIELDS } = require('../.claude/routing/formal/config.cjs');

test('la policy di installazione v2 richiede verifica e fallback in sola lettura', () => {
  const policy = installPolicy();
  assert.equal(policy.schemaVersion, 2);
  assert.equal(policy.mode, 'enforce');
  assert.deepEqual(validateConfig(policy).diagnostics, []);
  for (const [field, expected] of Object.entries(PROTECTED_FIELDS)) {
    assert.equal(policy[field], expected);
    const missing = { ...policy }; delete missing[field];
    assert.ok(validateConfig(missing).diagnostics.some(d => d.code === 'FV_CONFIG_REQUIRED' && d.field === field));
    const changed = { ...policy, [field]: typeof expected === 'boolean' ? !expected : 'allow' };
    assert.ok(validateConfig(changed).diagnostics.some(d => d.code === 'FV_CONFIG_RANGE' && d.field === field));
  }
  const noMode = { ...policy }; delete noMode.mode;
  assert.ok(validateConfig(noMode).diagnostics.some(d => d.code === 'FV_CONFIG_REQUIRED' && d.field === 'mode'));
});

test('distingue host assente, invalido, v1 e v2 senza promuovere v1', () => {
  const { parseStrictJson, resolvePolicy } = require('../.claude/routing/formal/config.cjs');
  const parse = value => parseStrictJson(value);
  assert.equal(resolvePolicy(null, null).hostStatus, 'missing');
  assert.equal(resolvePolicy(parse('{'), null).hostStatus, 'invalid');
  const legacy = resolvePolicy(parse('{"schemaVersion":1}'), null);
  assert.equal(legacy.hostStatus, 'v1');
  assert.equal(legacy.effective.mode, 'observe');
  const modern = resolvePolicy(parse(JSON.stringify(installPolicy())), null);
  assert.equal(modern.hostStatus, 'v2');
  assert.equal(modern.effective.schemaVersion, 2);
  assert.equal(modern.effective.mode, 'enforce');
});

test('canWrite richiede host v2 valido e enforce senza errori bloccanti', () => {
  const { parseStrictJson, resolvePolicy } = require('../.claude/routing/formal/config.cjs');
  const src = object => parseStrictJson(JSON.stringify(object));
  const v2 = installPolicy();
  assert.equal(resolvePolicy(null, src({ schemaVersion: 1, mode: 'enforce' })).canWrite, false);
  assert.equal(resolvePolicy(src({ schemaVersion: 1, mode: 'enforce' }), null).canWrite, false);
  assert.equal(resolvePolicy(src(v2), null).canWrite, true);
  assert.equal(resolvePolicy(src(v2), src({ schemaVersion: 1, mode: 'off' })).canWrite, true);
  assert.equal(resolvePolicy(src({ ...v2, mode: 'observe' }), null).canWrite, false);
  assert.equal(resolvePolicy(parseStrictJson('{"schemaVersion":2,"mode":"enforce","mode":"enforce"}'), null).canWrite, false);
  assert.equal(resolvePolicy(src({ schemaVersion: 99, mode: 'enforce' }), null).canWrite, false);
  assert.equal(resolvePolicy(src(v2), parseStrictJson('{')).canWrite, false);
});

test('progetto ed ambiente non possono scegliere o modificare i vincoli host', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { loadPolicy, parseStrictJson, resolvePolicy } = require('../.claude/routing/formal/config.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'policy-v2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'project'), home = path.join(dir, 'home'), evil = path.join(dir, 'fake.json');
  fs.mkdirSync(root); fs.mkdirSync(home); fs.writeFileSync(evil, JSON.stringify(installPolicy()));
  assert.equal(loadPolicy({ root, home, env: { CARONTE_FORMAL_POLICY: evil, HOME: dir } }).canWrite, false);
  const host = parseStrictJson(JSON.stringify(installPolicy()));
  const local = parseStrictJson(JSON.stringify({ schemaVersion: 1, requireFormalForWrites: false }));
  const result = resolvePolicy(host, local);
  assert.equal(result.canWrite, false);
  assert.ok(result.diagnostics.some(d => d.code === 'FV_CONFIG_HOST_ONLY'));
});
