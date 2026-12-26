'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lab = require('./helpers/formal-lab.cjs');

const { FormalViolation, knownDefect, findings, check, interleaveRead, cleanEnv, tempDir, put } = lab;

const voce = (id, stato) => ({
  id, proprieta: 'F00', casi: ['T00'], stato, file: ['x.cjs'], fase: 'P00', titolo: 'voce di prova',
});

// Registro temporaneo con X1 aperto e X2 corretto
function registro(t, voci = [voce('X1', 'aperto'), voce('X2', 'corretto')]) {
  const dir = tempDir(t);
  return put(dir, 'r.json', { version: 1, base: '6ed33f2', findings: voci });
}

test('aperto con violazione dello stesso id passa', async (t) => {
  const registry = registro(t);
  await knownDefect('X1', async () => { throw new FormalViolation('X1', 'v'); }, { registry });
});

test('aperto con ritorno normale fallisce con risulta corretto', async (t) => {
  const registry = registro(t);
  await assert.rejects(knownDefect('X1', async () => {}, { registry }), /risulta corretto: aggiorna stato in findings\.json/);
});

test('aperto con TypeError lo rilancia tale e quale', async (t) => {
  const registry = registro(t);
  const errore = new TypeError('tipo');
  await assert.rejects(knownDefect('X1', async () => { throw errore; }, { registry }), (e) => e === errore);
});

test('aperto con FormalViolation di altro id fallisce', async (t) => {
  const registry = registro(t);
  const altra = new FormalViolation('X2', 'altro');
  await assert.rejects(knownDefect('X1', async () => { throw altra; }, { registry }), (e) => e === altra);
});

test('corretto con ritorno normale passa', async (t) => {
  const registry = registro(t);
  await knownDefect('X2', async () => {}, { registry });
});

test('corretto con FormalViolation fallisce', async (t) => {
  const registry = registro(t);
  await assert.rejects(knownDefect('X2', async () => { throw new FormalViolation('X2', 'v'); }, { registry }), FormalViolation);
});

test('id ignoto fallisce', async (t) => {
  const registry = registro(t);
  await assert.rejects(knownDefect('ZZ', async () => {}, { registry }), /ZZ/);
});

test('check lancia FormalViolation solo se la condizione è falsa', () => {
  check('X1', true, 'ok');
  assert.throws(() => check('X1', false, 'no'), (e) => e instanceof FormalViolation && e.finding === 'X1' && e.name === 'FormalViolation');
});

test('interleaveRead esegue action una volta dopo la prima lettura', (t) => {
  const file = path.join(tempDir(t), 'p.txt');
  fs.writeFileSync(file, 'p');
  const out = interleaveRead(
    (f) => path.resolve(f) === file,
    () => fs.writeFileSync(file, 'q'),
    () => [fs.readFileSync(file, 'utf8'), fs.readFileSync(file, 'utf8')],
  );
  assert.deepEqual(out.result, ['p', 'q']);
  assert.equal(out.hits, 1);
});

test('interleaveRead senza agganci dà errore di impianto', () => {
  assert.throws(
    () => interleaveRead(() => false, () => {}, () => 1),
    (e) => !(e instanceof FormalViolation) && /interleaving non raggiunto/.test(e.message),
  );
});

test('interleaveRead ripristina fs.readFileSync se il corpo lancia', (t) => {
  const file = path.join(tempDir(t), 'p.txt');
  fs.writeFileSync(file, 'p');
  const originale = fs.readFileSync;
  assert.throws(() => interleaveRead(() => true, () => {}, () => { fs.readFileSync(file); throw new Error('corpo'); }), /corpo/);
  assert.equal(fs.readFileSync, originale);
});

test('cleanEnv toglie le tre famiglie anche se aggiunte dopo il caricamento', () => {
  process.env.CARONTE_PROVA = '1';
  process.env.CLAUDE_PROVA = '1';
  process.env.NODE_OPTIONS = '--no-warnings';
  try {
    const env = cleanEnv({ X: '1' });
    assert.equal(env.X, '1');
    assert.deepEqual(Object.keys(env).filter((k) => /^(CARONTE_|CLAUDE_)/.test(k) || k === 'NODE_OPTIONS'), []);
  } finally {
    delete process.env.CARONTE_PROVA;
    delete process.env.CLAUDE_PROVA;
    delete process.env.NODE_OPTIONS;
  }
});

test('registro con id doppio è rifiutato', (t) => {
  const registry = registro(t, [voce('X1', 'aperto'), voce('X1', 'aperto')]);
  assert.throws(() => findings(registry), /id doppio/);
});

test('registro con stato ignoto è rifiutato', (t) => {
  const registry = registro(t, [voce('X1', 'boh')]);
  assert.throws(() => findings(registry), /stato ignoto/);
});

test('registro reale: 12 voci e file esistenti', () => {
  const voci = findings();
  assert.equal(voci.length, 12);
  for (const v of voci) {
    for (const f of v.file) assert.ok(fs.existsSync(path.join(lab.SRC, f)), f);
  }
});
