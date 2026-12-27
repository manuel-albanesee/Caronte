'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES, OFF, TEST_OFF, TEST_FILE, LINT_FILE, RULES_SINCE, rulesSha256 } = require('../tools/static-analysis/eslint-rules.cjs');
const { PINNED } = require('../tools/static-analysis/lint-tools.cjs');
const { analyzerFor, ANALYZERS } = require('../tools/static-analysis/analyzers.cjs');

const EXPECTED = {
  alta: ['no-extra-arguments', 'no-element-overwrite', 'no-identical-expressions', 'no-all-duplicated-branches',
    'code-eval', 'no-delete-var'],
  media: ['super-linear-regex', 'hashing', 'no-ignored-exceptions', 'block-scoped-var',
    'no-floating-point-equality', 'publicly-writable-directories', 'no-clear-text-protocols'],
  bassa: ['no-nested-conditional', 'no-nested-template-literals', 'no-nested-assignment', 'void-use',
    'single-char-in-character-classes', 'concise-regex', 'single-character-alternation', 'no-redundant-boolean'],
};
const OFF_IDS = ['cognitive-complexity', 'regex-complexity', 'no-identical-functions', 'no-duplicate-string',
  'no-inverted-boolean-check', 'no-os-command-from-path', 'file-permissions', 'no-unused-vars', 'assertions-in-tests',
  'explicit-test-skip', 'no-unenclosed-multiline-block', 'updated-loop-counter', 'no-control-regex']
  .map(i => `sonarjs/${i}`);
const TEST_OFF_IDS = ['publicly-writable-directories', 'no-clear-text-protocols', 'no-floating-point-equality']
  .map(i => `sonarjs/${i}`);

function expectedTable() {
  const table = {};
  for (const [severity, ids] of Object.entries(EXPECTED)) for (const id of ids) table[`sonarjs/${id}`] = severity;
  table['no-unused-vars'] = 'media';
  return table;
}

test('ogni regola ha la sua gravità', () => {
  const actual = Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, r.severity]));
  assert.deepEqual(actual, expectedTable());
  assert.equal(Object.keys(RULES).length, 22);
});

test('no-unused-vars ha le opzioni del punto 3 e le altre non ne hanno', () => {
  assert.deepEqual(RULES['no-unused-vars'].options,
    { ignoreRestSiblings: true, argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' });
  const withOptions = Object.keys(RULES).filter(id => RULES[id].options);
  assert.deepEqual(withOptions, ['no-unused-vars']);
});

test('OFF e TEST_OFF hanno gli id attesi e motivi in italiano non vuoti', () => {
  assert.deepEqual(Object.keys(OFF).sort(), [...OFF_IDS].sort());
  assert.deepEqual(Object.keys(TEST_OFF).sort(), [...TEST_OFF_IDS].sort());
  for (const reason of [...Object.values(OFF), ...Object.values(TEST_OFF)]) {
    assert.equal(typeof reason, 'string');
    assert.ok(reason.length >= 10 && reason.length < 80, reason);
  }
  for (const id of Object.keys(OFF)) assert.ok(!(id in RULES), id);
});

test('TEST_FILE: casi positivi e negativi', () => {
  assert.equal(TEST_FILE.source, '(^|\\/)(test|tests|__tests__)\\/|\\.(test|spec)\\.[cm]?[jt]sx?$');
  for (const p of ['tests/a.cjs', 'a/test/b.js', 'x/__tests__/y.ts', 'a.test.js', 'a/b.spec.ts', 'a.test.cts', 'a.spec.mjs', 'a.test.tsx'])
    assert.ok(TEST_FILE.test(p), p);
  for (const p of ['src/a.js', 'latest/a.js', 'contest/a.js', 'a.test.json', 'a.tests.js', 'a.test.py', 'mytests/a.js'])
    assert.ok(!TEST_FILE.test(p), p);
});

test('LINT_FILE: tutte le estensioni ammesse e solo quelle', () => {
  for (const e of ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'mts', 'cts']) assert.ok(LINT_FILE.test(`a/b.${e}`), e);
  for (const p of ['a.json', 'a.md', 'a.py', 'a.js.map', 'a.jsx.bak', 'js', 'a.d.txt', 'ajs']) assert.ok(!LINT_FILE.test(p), p);
});

test('rulesSha256 è esadecimale di 64 caratteri e stabile', () => {
  const h = rulesSha256();
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(rulesSha256(), h);
});

test('A6: rulesSha256 cambia con regola, opzione o versione', () => {
  const base = rulesSha256();
  const added = { ...RULES, 'sonarjs/extra': { severity: 'bassa' } };
  const sev = { ...RULES, 'sonarjs/code-eval': { severity: 'bassa' } };
  const opt = { ...RULES, 'no-unused-vars': { severity: 'media', options: { ...RULES['no-unused-vars'].options, caughtErrors: 'all' } } };
  const { 'sonarjs/void-use': _gone, ...removed } = RULES;
  const pinned = { ...PINNED, eslint: '0.0.0' };
  const hashes = [rulesSha256(added), rulesSha256(sev), rulesSha256(opt), rulesSha256(removed),
    rulesSha256(RULES, TEST_OFF, pinned), rulesSha256(RULES, { ...TEST_OFF, 'sonarjs/x': 'y' }), rulesSha256(RULES, {})];
  for (const h of hashes) assert.notEqual(h, base);
  assert.equal(new Set([base, ...hashes]).size, hashes.length + 1);
});

test('rulesSha256: l\'ordine delle chiavi non conta, nemmeno annidato', () => {
  const reversed = Object.fromEntries(Object.entries(RULES).reverse().map(([id, r]) =>
    [id, r.options ? { options: Object.fromEntries(Object.entries(r.options).reverse()), severity: r.severity } : r]));
  assert.equal(rulesSha256(reversed, Object.fromEntries(Object.entries(TEST_OFF).reverse()),
    Object.fromEntries(Object.entries(PINNED).reverse())), rulesSha256());
});

test('rulesSha256: gli array tengono l\'ordine', () => {
  const a = { r: { severity: 'alta', options: [1, 2] } };
  const b = { r: { severity: 'alta', options: [2, 1] } };
  assert.notEqual(rulesSha256(a, {}, {}), rulesSha256(b, {}, {}));
});

test('analyzerFor: eslint per LINT_FILE, altrimenti null', () => {
  assert.deepEqual(ANALYZERS.map(a => a.id), ['eslint', 'ruff', 'spotbugs']);
  assert.equal(analyzerFor('a/b.cts').id, 'eslint');
  assert.equal(analyzerFor('a/b.jsx').id, 'eslint');
  assert.equal(analyzerFor('a/b.md'), null);
  assert.equal(analyzerFor('a/b.py').id, 'ruff');
  assert.equal(analyzerFor('a/B.java').id, 'spotbugs');
});

// Chi cambia le regole, le opzioni o le versioni aggiorna insieme l'impronta e RULES_SINCE.
test('rulesSha256 e RULES_SINCE sono fissati insieme', () => {
  assert.equal(rulesSha256(), 'a787fe96c6209137a5e6cab685776a39e80611b1621bb86479986f0a1df3ccb0');
  assert.equal(RULES_SINCE, '2026-12-27T00:00:00.000Z');
  assert.equal(new Date(RULES_SINCE).toISOString(), RULES_SINCE);
});
