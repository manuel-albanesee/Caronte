'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { buildConfig, toFindings, TEST_GLOBS } = require('../tools/static-analysis/eslint-runner.cjs');
const { RULES, OFF, TEST_OFF, TEST_FILE } = require('../tools/static-analysis/eslint-rules.cjs');
const lintTools = require('../tools/static-analysis/lint-tools.cjs');

const ROOT = path.join(__dirname, '..');
const RUNNER = path.join(ROOT, 'tools', 'static-analysis', 'eslint-runner.cjs');
const fakePlugin = { rules: {} };
const fakeParser = { parse() {} };

function configRules(config) {
  return config.filter(c => c.rules && !c.files).map(c => c.rules);
}

test('A5: buildConfig produce warn uguali a RULES', () => {
  const config = buildConfig(fakePlugin, fakeParser);
  assert.equal(config[0].plugins.sonarjs, fakePlugin);
  const expected = Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, r.options ? ['warn', r.options] : 'warn']));
  assert.deepEqual(config[0].rules, expected);
  assert.deepEqual(config[0].rules['no-unused-vars'], ['warn', RULES['no-unused-vars'].options]);
  assert.equal(config[0].rules['sonarjs/code-eval'], 'warn');
});

test('A5: nessuna regola OFF è attiva', () => {
  const config = buildConfig(fakePlugin, fakeParser);
  for (const rules of config.map(c => c.rules || {})) {
    for (const id of Object.keys(OFF)) {
      const level = rules[id];
      const first = Array.isArray(level) ? level[0] : level;
      assert.ok(first === undefined || first === 'off', id);
    }
  }
  assert.equal(configRules(config).length, 1);
});

test('A5: TEST_OFF spente solo nei file di test', () => {
  const config = buildConfig(fakePlugin, fakeParser);
  const withOff = config.filter(c => c.rules && Object.values(c.rules).includes('off'));
  assert.equal(withOff.length, 1);
  assert.deepEqual(withOff[0].files, TEST_GLOBS);
  assert.deepEqual(withOff[0].rules, Object.fromEntries(Object.keys(TEST_OFF).map(id => [id, 'off'])));
  assert.equal(Object.keys(withOff[0].rules).length, 3);
});

test('A5: i glob dei test coincidono con TEST_FILE', () => {
  const match = p => TEST_GLOBS.some(g => path.posix.matchesGlob(p, g));
  for (const p of ['tests/a.cjs', 'a/test/b.js', 'x/__tests__/y.ts', 'a.test.js', 'a/b.spec.ts', 'src/a.test.cts'])
    assert.ok(match(p) && TEST_FILE.test(p), p);
  for (const p of ['src/a.js', 'contest/a.js', 'a.test.json', 'mytests/a.js', 'a.tests.js'])
    assert.ok(!match(p) && !TEST_FILE.test(p), p);
});

test('A5: moduli, commonjs e TypeScript senza project', () => {
  const config = buildConfig(fakePlugin, fakeParser);
  const by = glob => config.find(c => c.files && c.files.includes(glob));
  for (const g of ['**/*.js', '**/*.mjs', '**/*.jsx']) {
    assert.equal(by(g).languageOptions.sourceType, 'module');
    assert.equal(by(g).languageOptions.ecmaVersion, 'latest');
  }
  assert.equal(by('**/*.cjs').languageOptions.sourceType, 'commonjs');
  assert.equal(by('**/*.cjs').languageOptions.ecmaVersion, 'latest');
  for (const g of ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts']) {
    const lo = by(g).languageOptions;
    assert.equal(lo.parser, fakeParser);
    assert.equal(lo.ecmaVersion, 'latest');
    assert.equal(lo.parserOptions, undefined);
  }
});

test('A16: un errore di parsing diventa fatal', () => {
  const found = toFindings('a.js', [{ fatal: true, ruleId: null, line: 3, column: 4, message: 'Parsing error' }]);
  assert.deepEqual(found, [{ path: 'a.js', ruleId: 'fatal', line: 3, column: 4, message: 'Parsing error' }]);
  assert.equal(toFindings('a.js', [{ ruleId: null, line: 1, column: 1, message: 'm' }])[0].ruleId, 'fatal');
  assert.equal(toFindings('a.js', [{ fatal: true, ruleId: 'x/y', line: 1, column: 1, message: 'm' }])[0].ruleId, 'fatal');
});

test('toFindings: una regola normale resta e i campi sono quelli attesi', () => {
  const found = toFindings('p/q.ts', [{ ruleId: 'sonarjs/code-eval', line: 7, column: 2, message: 'm', severity: 1 }]);
  assert.deepEqual(found, [{ path: 'p/q.ts', ruleId: 'sonarjs/code-eval', line: 7, column: 2, message: 'm' }]);
  assert.deepEqual(toFindings('a.js', []), []);
  const bare = toFindings('a.js', [{ ruleId: 'x/y', message: 'm' }])[0];
  assert.equal(bare.line, 1);
  assert.equal(bare.column, 1);
});

const lintOk = lintTools.check().ok;

function runRunner(files) {
  const input = JSON.stringify({ toolsDir: lintTools.check().dir, root: ROOT, files });
  const r = spawnSync(process.execPath, [RUNNER], { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('A18: prova reale con lo strumento installato', { skip: !lintOk && 'lint non installato (eslint mancante)' }, () => {
  const found = runRunner([
    { path: 'a.cjs', text: 'function f(a) { return a; } f(1, 2);\nconst obj = {};\nconst { a: _x, ...r } = obj;\nmodule.exports = r;\n' },
    { path: 'b.ts', text: 'interface I { a: number }\nexport const x: I = { a: 1 };\n' },
    { path: 'c.js', text: 'const = ;' },
    { path: 'd.cjs', text: '/* eslint-disable */\nfunction f(a) { return a; } f(1, 2);\nmodule.exports = f;\n' },
  ]);
  const of = p => found.filter(f => f.path === p);
  assert.deepEqual(of('a.cjs').map(f => [f.ruleId, f.line]), [['sonarjs/no-extra-arguments', 1]]);
  assert.deepEqual(of('b.ts'), []);
  assert.deepEqual(of('c.js').map(f => f.ruleId), ['fatal']);
  assert.deepEqual(of('d.cjs').map(f => [f.ruleId, f.line]), [['sonarjs/no-extra-arguments', 2]]);
});
