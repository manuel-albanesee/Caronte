'use strict';
// Prova esaustiva della grammatica dei comandi: tutte le sequenze fino a 6 token su 9.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const runners = require(path.join(root, '.claude', 'routing', 'runners.cjs'));
const delivery = require(path.join(root, '.claude', 'routing', 'delivery.cjs'));

const ALPHABET = ['node', '--test', 'node_modules/vitest/vitest.mjs', 'run', 'node_modules/jest/bin/jest.js',
  '--runInBand', '--runTestsByPath', 'a.test.ts', '--coverage'];
const MAX = 6;

// Specifica scritta a mano, indipendente dal codice: lavora sulla stringa con espressioni regolari.
const SPEC_NODE = /^node --test(?: \S+)*$/;
const SPEC_VITEST = /^node node_modules\/vitest\/vitest\.mjs run((?: [^-\s]\S*)+)$/;
const SPEC_JEST = /^node node_modules\/jest\/bin\/jest\.js --runInBand --runTestsByPath((?: [^-\s]\S*)+)$/;

function words(text) { return text.split(' ').filter((w) => w.length > 0); }

function specMatches(text) {
  const found = [];
  const node = SPEC_NODE.exec(text);
  if (node) {
    const rest = words(text).slice(2);
    const tests = rest.filter((w) => w[0] !== '-');
    if (tests.length) found.push({ runner: 'node', tests, flags: rest.filter((w) => w[0] === '-') });
  }
  const vitest = SPEC_VITEST.exec(text);
  if (vitest) found.push({ runner: 'vitest', tests: words(vitest[1]) });
  const jest = SPEC_JEST.exec(text);
  if (jest) found.push({ runner: 'jest', tests: words(jest[1]) });
  return found;
}

function* sequences(length, alphabet = ALPHABET) {
  const index = new Array(length).fill(0);
  for (;;) {
    yield index.map((i) => alphabet[i]);
    let pos = length - 1;
    while (pos >= 0 && ++index[pos] === alphabet.length) index[pos--] = 0;
    if (pos < 0) return;
  }
}

// Confronta parseTestCommand con la specifica su ogni comando; restituisce difetti e conteggi.
function compare(commands, specOf, check) {
  let total = 0;
  let accepted = 0;
  const defects = [];
  for (const text of commands) {
    total += 1;
    const spec = specOf(text);
    const got = runners.parseTestCommand(text);
    if (spec.length > 1) defects.push(`runner non unico: ${text}`);
    if (!got) {
      if (spec.length) defects.push(`rifiutato: ${text}`);
      continue;
    }
    accepted += 1;
    if (!spec.length) { defects.push(`accettato: ${text}`); continue; }
    const same = spec[0].runner === got.runner && JSON.stringify(spec[0].tests) === JSON.stringify(got.tests)
      && (got.runner !== 'node' || JSON.stringify(spec[0].flags) === JSON.stringify(got.flags));
    if (!same) defects.push(`diverso: ${text}`);
    const again = runners.parseTestCommand(runners.formatTestCommand(got.runner, got.tests));
    if (!again || again.runner !== got.runner || JSON.stringify(again.tests) !== JSON.stringify(got.tests)) defects.push(`ritorno: ${text}`);
  }
  check(defects, accepted);
  return { total, accepted };
}

function* allSequences(max) {
  for (let length = 1; length <= max; length += 1) {
    for (const tokens of sequences(length)) yield tokens.join(' ');
  }
}

test('grammatica: tutte le sequenze fino a 6 token coincidono con la specifica', () => {
  const started = Date.now();
  const { total, accepted } = compare(allSequences(MAX), specMatches, (defects, ok) => {
    assert.deepEqual(defects.slice(0, 5), []);
    assert.ok(ok > 1000, `accettati ${ok}`);
  });
  console.log(`# grammatica: ${total} comandi, ${accepted} accettati, ${Date.now() - started} ms`);
});

const PY_ALPHABET = ['python', 'python3', 'node', '-m', 'pytest', '-p', 'no:cacheprovider', 'a_test.py', '-q'];
const PY_HEADS = ['python', 'python3', 'node'];
const PY_PREFIX = ['python', '-m', 'pytest', '-p', 'no:cacheprovider'];
const SPEC_PYTEST = /^python3? -m pytest -p no:cacheprovider((?: [^-\s]\S*)+)$/;

function specPytest(text) {
  const m = SPEC_PYTEST.exec(text);
  return m ? [{ runner: 'pytest', tests: words(m[1]) }] : [];
}

function* pytestCommands() {
  for (let length = 1; length <= 6; length += 1) {
    for (const tokens of sequences(length, PY_ALPHABET)) {
      if (!PY_HEADS.includes(tokens[0])) continue;
      yield tokens.join(' ');
    }
  }
  for (let length = 1; length <= 3; length += 1) {
    for (const tokens of sequences(length, PY_ALPHABET)) yield [...PY_PREFIX, ...tokens].join(' ');
  }
}

test('grammatica pytest: sequenze da 1 a 6 token e prefisso esatto con code da 1 a 3 token', () => {
  const started = Date.now();
  const { total, accepted } = compare(pytestCommands(), specPytest, (defects, ok) => {
    assert.deepEqual(defects.slice(0, 5), []);
    assert.ok(ok > 100, `accettati ${ok}`);
  });
  const ms = Date.now() - started;
  console.log(`# grammatica pytest: ${total} comandi, ${accepted} accettati, ${ms} ms`);
});

test('flag di rimappatura: senza = rifiutati, con = accettati in flags', () => {
  for (const flag of ['--import', '--require', '-r', '--loader', '--experimental-loader']) {
    assert.equal(runners.parseTestCommand(`node --test ${flag} x a.js`), null, flag);
    assert.equal(runners.parseTestCommand(`node --test a.js ${flag}`), null, flag);
    const ok = runners.parseTestCommand(`node --test ${flag}=x a.js`);
    assert.deepEqual(ok, { runner: 'node', tests: ['a.js'], flags: [`${flag}=x`] }, flag);
  }
});

// Comando di delivery.cjs reso relativo alla root e senza il percorso di node.
function relativeCommand(dir, test) {
  const [exe, args] = delivery.testCommand(dir, { because: 'prova', ...test });
  assert.equal(exe, process.execPath);
  const rel = args.map((a) => (path.isAbsolute(a) ? path.relative(dir, a).split(path.sep).join('/') : a));
  return ['node', ...rel].join(' ');
}

test('testCommand di delivery.cjs è riconducibile a un comando accettato', () => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ub-grammar-')));
  const node = relativeCommand(dir, { runner: 'node', file: 'a.test.js' });
  assert.deepEqual(runners.parseTestCommand(node), { runner: 'node', tests: ['a.test.js'], flags: ['--test-reporter=tap'] });
  const vitest = relativeCommand(dir, { runner: 'vitest', file: 'a.test.ts' });
  assert.equal(vitest, 'node node_modules/vitest/vitest.mjs run a.test.ts');
  assert.deepEqual(runners.parseTestCommand(vitest), { runner: 'vitest', tests: ['a.test.ts'] });
  const jest = relativeCommand(dir, { runner: 'jest', file: 'a.test.ts' });
  assert.equal(jest, 'node node_modules/jest/bin/jest.js --runInBand --runTestsByPath a.test.ts');
  assert.deepEqual(runners.parseTestCommand(jest), { runner: 'jest', tests: ['a.test.ts'] });
});
