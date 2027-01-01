'use strict';
// F05 T13: la validità di una fase ICM è legata a input, contratto, output, file del verify e regole di policy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
// Iniezione solo nel modulo ICM caricato da questo test: il parser e la fusione
// restano reali, ma il percorso host è una fixture temporanea.
const config = require('../.claude/routing/formal/config.cjs');
const realLoadPolicy = config.loadPolicy;
let fixtureHostPath;
config.loadPolicy = options => realLoadPolicy(fixtureHostPath ? { ...options, hostPath: fixtureHostPath } : options);
const { loadRun, check, valid, status } = require('../.claude/routing/icm.cjs');
config.loadPolicy = realLoadPolicy;
const hook = require('../.claude/hooks/icm-task.cjs');

const kit = path.resolve(__dirname, '..');
const hookFile = path.join(kit, '.claude', 'hooks', 'icm-task.cjs');
const MANIFEST = '.icm/st/run.json';
const POLICY = '.claude/routing/policy.json';
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const OK = { command: process.execPath, args: ['-e', 'process.exit(0)'] };
const write = (root, name, text) => { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const mk = (id, extra = {}) => ({ id, contract: 'c-' + id + '.md', inputs: ['in-' + id + '.txt'], outputs: ['out-' + id + '.txt'], dependsOn: [], verify: OK, ...extra });

function tmp(t, prefix = 'icm stamp-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
// s1 (a.x) <- s2 (a.x); s3 indipendente (b.y)
function fixture(t, stages) {
  const root = tmp(t);
  for (const id of ['s1', 's2', 's3']) for (const n of ['c-', 'in-', 'out-']) write(root, n + id + (n === 'c-' ? '.md' : '.txt'), n + id);
  write(root, POLICY, JSON.stringify({ a: { x: 1 }, b: { y: 1 } }));
  setManifest(root, stages || [mk('s1', { rules: ['a.x'] }), mk('s2', { rules: ['a.x'], dependsOn: ['s1'] }), mk('s3', { rules: ['b.y'] })]);
  return root;
}
const setManifest = (root, stages) => write(root, MANIFEST, JSON.stringify({ version: 1, runId: 'st-1', stages }));
const load = root => loadRun(root, MANIFEST);
const receiptFile = (root, id) => path.join(root, '.icm', 'st', '.state-st-1', id + '.json');
const readReceipt = (root, id) => JSON.parse(fs.readFileSync(receiptFile(root, id), 'utf8'));
const writeReceipt = (root, id, rec) => fs.writeFileSync(receiptFile(root, id), JSON.stringify(rec));
function checkAll(root, ids = ['s1', 's2', 's3']) {
  for (const id of ids) assert.equal(check(load(root), id).status, 'pass', 'impianto: check ' + id);
}
const ok = (root, id) => valid(load(root), id);
const state = root => ['s1', 's2', 's3'].map(id => ok(root, id).ok);

// Il percorso esplicito è supportato da loadPolicy; non simula protezioni host OS.
function withFormal(t, content) {
  const dir = tmp(t, 'icm host-'), file = path.join(dir, 'policy.json');
  if (content !== undefined) fs.writeFileSync(file, content);
  const old = fixtureHostPath;
  fixtureHostPath = file;
  t.after(() => { fixtureHostPath = old; });
  return file;
}
const enforce = t => withFormal(t, '{"schemaVersion":1,"mode":"enforce"}');

// Scrive la ricevuta come faceva il codice precedente (senza stampVersion, senza regole).
function writeV1(root, id, { inputStamp, signature } = {}) {
  const run = load(root), s = run.data.stages.find(x => x.id === id);
  const files = {};
  for (const p of [...new Set([s.contract, ...s.inputs])].sort()) files[p] = sha(fs.readFileSync(path.join(root, p)));
  const dependencies = s.dependsOn.map(d => readReceipt(root, d).signature);
  const stamp = inputStamp || sha(JSON.stringify({ version: run.data.version, runId: run.data.runId, stage: s, files, dependencies }));
  const outputs = {};
  for (const p of [...new Set(s.outputs)].sort()) outputs[p] = sha(fs.readFileSync(path.join(root, p)));
  const rec = { status: 'pass', at: new Date().toISOString(), inputStamp: stamp, inputFiles: files, outputs,
    signature: signature || sha(JSON.stringify({ inputStamp: stamp, outputs })) };
  fs.mkdirSync(path.dirname(receiptFile(root, id)), { recursive: true });
  writeReceipt(root, id, rec);
  return rec;
}
const LEGACY_REASON = 'pass attuale (ricevuta v1, regole non verificate)';
const CHANGED = 'input, contratto, configurazione o output modificati';

test('F05 T13: contenuto della ricevuta v2 con stampVersion, rules e verifyFiles', t => {
  const root = fixture(t, [mk('s1', { rules: ['a.x', 'b.y'], verify: { command: process.execPath, args: ['-e', 'process.exit(0)', 'in-s1.txt'] } })]);
  check(load(root), 's1');
  const rec = readReceipt(root, 's1');
  assert.equal(rec.stampVersion, 2);
  assert.deepEqual(rec.rules.ids, ['a.x', 'b.y']);
  assert.match(rec.rules.digest, /^[0-9a-f]{64}$/);
  assert.deepEqual(rec.verifyFiles, { 'in-s1.txt': sha('in-s1') });
  assert.equal(rec.signature, sha(JSON.stringify({ stampVersion: 2, inputStamp: rec.inputStamp, outputs: rec.outputs })));
  assert.equal(ok(root, 's1').reason, 'pass attuale');
});
test('F05 T13: senza rules la ricevuta registra ids * e digest della policy', t => {
  const root = fixture(t, [mk('s1')]);
  check(load(root), 's1');
  assert.deepEqual(readReceipt(root, 's1').rules.ids, ['*']);
});

test('F05 T13: modifica dell\'input dopo il pass invalida fase e discendente, il ramo indipendente resta valido', t => {
  const root = fixture(t);
  checkAll(root);
  assert.deepEqual(state(root), [true, true, true]);
  write(root, 'in-s1.txt', 'cambiato');
  assert.deepEqual(state(root), [false, false, true]);
  assert.equal(ok(root, 's1').reason, CHANGED);
  assert.equal(ok(root, 's2').reason, 'dipendenza non valida: s1');
});
test('F05 T13: modifica del contratto invalida la fase e il discendente', t => {
  const root = fixture(t);
  checkAll(root);
  write(root, 'c-s1.md', 'altro');
  assert.deepEqual(state(root), [false, false, true]);
});
test('F05 T13: modifica dell\'output invalida la fase', t => {
  const root = fixture(t);
  checkAll(root);
  write(root, 'out-s2.txt', 'altro');
  assert.deepEqual(state(root), [true, false, true]);
});
test('F05 T13: modifica del file citato dal verify invalida la fase', t => {
  const root = fixture(t, [mk('s1', { rules: ['a.x'], verify: { command: process.execPath, args: ['verify.cjs'] } })]);
  write(root, 'verify.cjs', 'process.exit(0)');
  check(load(root), 's1');
  assert.equal(ok(root, 's1').ok, true);
  write(root, 'verify.cjs', 'process.exit(0);');
  assert.deepEqual(ok(root, 's1'), { ok: false, reason: CHANGED });
});
test('F05 T13: il comando del verify che è un file del progetto entra nella verifica', t => {
  // Il comando non viene eseguito: Windows non avvia uno script senza interprete.
  const guard = require('../.claude/routing/isolation-guard.cjs'), before = guard.confinedOrPlain;
  t.after(() => { guard.confinedOrPlain = before; });
  guard.confinedOrPlain = () => () => ({ status: 0, stdout: '', stderr: '' });
  const root = fixture(t, [mk('s1', { rules: ['a.x'], verify: { command: './tool.cjs', args: [] } })]);
  write(root, 'tool.cjs', '#!/usr/bin/env node\nprocess.exit(0)\n');
  check(load(root), 's1');
  assert.deepEqual(Object.keys(readReceipt(root, 's1').verifyFiles), ['./tool.cjs']);
  write(root, 'tool.cjs', '#!/usr/bin/env node\nprocess.exit(0) \n');
  assert.equal(ok(root, 's1').ok, false);
});
test('F05 T13: argomenti cartella, inesistenti, flag ed esterni al progetto non entrano in verifyFiles', t => {
  const outside = path.join(tmp(t, 'icm out-'), 'ext.txt');
  fs.writeFileSync(outside, 'x');
  const root = fixture(t, [mk('s1', { rules: ['a.x'], verify: { command: process.execPath, args: ['-e', 'process.exit(0)', 'sub', 'manca.txt', outside, '../ext.txt', 'in-s1.txt'] } })]);
  fs.mkdirSync(path.join(root, 'sub'));
  check(load(root), 's1');
  assert.deepEqual(Object.keys(readReceipt(root, 's1').verifyFiles), ['in-s1.txt']);
  assert.equal(ok(root, 's1').ok, true);
});

test('F05 T13: una regola dichiarata invalida solo il ramo che la dichiara', t => {
  const root = fixture(t);
  checkAll(root);
  write(root, POLICY, JSON.stringify({ a: { x: 1 }, b: { y: 2 } }));
  assert.deepEqual(state(root), [true, true, false]);
  write(root, POLICY, JSON.stringify({ a: { x: 2 }, b: { y: 2 } }));
  assert.deepEqual(state(root), [false, false, false]);
});
test('F05 T13: una chiave di policy non dichiarata non invalida la fase con rules', t => {
  const root = fixture(t);
  checkAll(root);
  write(root, POLICY, JSON.stringify({ a: { x: 1 }, b: { y: 1 }, c: 5 }));
  assert.deepEqual(state(root), [true, true, true]);
});
test('F05 T13: regola dichiarata ma assente vale null e poi aggiunta invalida la fase', t => {
  const root = fixture(t, [mk('s1', { rules: ['z.q'] })]);
  check(load(root), 's1');
  assert.equal(ok(root, 's1').ok, true);
  write(root, POLICY, JSON.stringify({ a: { x: 1 }, z: { q: 1 } }));
  assert.equal(ok(root, 's1').ok, false);
});
test('F05 T13: una regola esplicitamente null equivale a una assente', t => {
  const root = fixture(t, [mk('s1', { rules: ['z.q'] })]);
  check(load(root), 's1');
  write(root, POLICY, JSON.stringify({ z: { q: null } }));
  assert.equal(ok(root, 's1').ok, true);
});
test('F05 T13: una chiave ereditata come constructor non viene risolta', t => {
  const root = fixture(t, [mk('s1', { rules: ['constructor.name'] })]);
  check(load(root), 's1');
  write(root, POLICY, JSON.stringify({ constructor: { name: 'x' } }));
  assert.equal(ok(root, 's1').ok, false, 'una chiave propria è risolta');
  write(root, POLICY, JSON.stringify({}));
  assert.equal(ok(root, 's1').ok, true, 'una chiave ereditata resta null');
});
test('F05 T13: policy.json assente con rules e senza', t => {
  const root = fixture(t, [mk('s1', { rules: ['a.x'] }), mk('s3')]);
  fs.rmSync(path.join(root, POLICY));
  checkAll(root, ['s1', 's3']);
  assert.equal(ok(root, 's1').ok, true);
  assert.equal(ok(root, 's3').ok, true);
  write(root, POLICY, '{}');
  assert.equal(ok(root, 's1').ok, true, 'a.x è null in entrambi i casi');
  assert.equal(ok(root, 's3').ok, false, 'senza rules conta il file');
});
test('F05 T13: senza rules policy.json invalida tutte le fasi', t => {
  const root = fixture(t, [mk('s1'), mk('s2', { dependsOn: ['s1'] }), mk('s3')]);
  checkAll(root);
  assert.deepEqual(state(root), [true, true, true]);
  write(root, POLICY, '{"mode":"strict"}');
  assert.deepEqual(state(root), [false, false, false]);
  assert.equal(ok(root, 's3').reason, CHANGED);
});
test('F05 T13: senza rules cambia anche la policy formale', t => {
  const file = withFormal(t, '{"schemaVersion":1,"mode":"observe"}');
  const root = fixture(t, [mk('s1')]);
  check(load(root), 's1');
  assert.equal(ok(root, 's1').ok, true);
  fs.writeFileSync(file, '{"schemaVersion":1,"mode":"enforce"}');
  assert.equal(ok(root, 's1').ok, false);
});
test('F05 T13: status mostra la fase non valida dopo il cambio di una regola', t => {
  const root = fixture(t);
  checkAll(root);
  write(root, POLICY, JSON.stringify({ a: { x: 1 }, b: { y: 3 } }));
  const s = status(load(root)).stages.find(x => x.id === 's3');
  assert.equal(s.evidence.current, false);
});

test('F05 T13: ricevuta v2 manomessa nella signature è incoerente', t => {
  const root = fixture(t);
  checkAll(root, ['s1']);
  const rec = readReceipt(root, 's1');
  writeReceipt(root, 's1', { ...rec, signature: sha('x') });
  assert.deepEqual(ok(root, 's1'), { ok: false, reason: 'ricevuta incoerente' });
});
test('F05 T13: la signature v2 senza stampVersion non è accettata', t => {
  const root = fixture(t);
  checkAll(root, ['s1']);
  const rec = readReceipt(root, 's1');
  writeReceipt(root, 's1', { ...rec, signature: sha(JSON.stringify({ inputStamp: rec.inputStamp, outputs: rec.outputs })) });
  assert.equal(ok(root, 's1').reason, 'ricevuta incoerente');
});
test('F05 T13: una ricevuta v2 è confrontata per intero anche in enforce', t => {
  enforce(t);
  const root = fixture(t);
  checkAll(root);
  assert.deepEqual(state(root), [true, true, true]);
  write(root, POLICY, JSON.stringify({ a: { x: 9 }, b: { y: 1 } }));
  assert.deepEqual(state(root), [false, false, true]);
});

test('F05 T13: ricevuta v1 valida in osservazione con legacy e motivo esatto', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1', { rules: ['a.x'] })]);
  writeV1(root, 's1');
  assert.deepEqual(ok(root, 's1'), { ok: true, legacy: true, reason: LEGACY_REASON });
});
test('F05 T13: ricevuta v1 rifiutata in enforce', t => {
  enforce(t);
  const root = fixture(t, [mk('s1', { rules: ['a.x'] })]);
  writeV1(root, 's1');
  assert.deepEqual(ok(root, 's1'), { ok: false, reason: 'ricevuta ICM v1 senza regole: ripetere il check' });
});
test('F05 T13: ricevuta v1 con input cambiato non è valida', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1', { rules: ['a.x'] })]);
  writeV1(root, 's1');
  write(root, 'in-s1.txt', 'altro');
  assert.deepEqual(ok(root, 's1'), { ok: false, reason: CHANGED });
});
test('F05 T13: ricevuta v1 con output cambiato non è valida', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1');
  write(root, 'out-s1.txt', 'altro');
  assert.deepEqual(ok(root, 's1'), { ok: false, reason: CHANGED });
});
test('F05 T13: ricevuta v1 con signature errata è incoerente', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1', { signature: sha('errata') });
  assert.deepEqual(ok(root, 's1'), { ok: false, reason: 'ricevuta incoerente' });
});
test('F05 T13: ricevuta v1 con inputStamp errato non è valida', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1', { inputStamp: sha('altro') });
  assert.equal(ok(root, 's1').ok, false);
});
test('F05 T13: la ricevuta v1 del ramo di base fa partire la dipendenza legacy', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1'), mk('s2', { dependsOn: ['s1'] })]);
  writeV1(root, 's1');
  writeV1(root, 's2');
  assert.equal(ok(root, 's2').legacy, true);
  write(root, POLICY, '{}');
  assert.equal(ok(root, 's2').legacy, true, 'v1 non verifica le regole: nessuna riverifica in massa');
});
test('F05 T13: dopo il check la ricevuta v1 viene riscritta come v2', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1', { rules: ['a.x'] })]);
  writeV1(root, 's1');
  check(load(root), 's1');
  assert.equal(readReceipt(root, 's1').stampVersion, 2);
  assert.equal(ok(root, 's1').legacy, undefined);
});

test('F05 T13: rules non valide rifiutate con «rules di fase non valide»', t => {
  for (const rules of ['a.b', [], ['a', 'a'], ['a', 1], [null], ['a..b'], ['.a'], ['a.'], ['a b'], [''], {}, ['a/b']]) {
    const root = fixture(t, [mk('s1', { rules })]);
    assert.throws(() => load(root), { message: 'rules di fase non valide: s1' }, JSON.stringify(rules));
  }
});
test('F05 T13: rules valide ammesse, anche con trattino e più chiavi', t => {
  for (const rules of [['a.b-c'], ['a'], ['a_b.c-d.e1'], ['a', 'b.c']]) {
    const root = fixture(t, [mk('s1', { rules })]);
    assert.doesNotThrow(() => load(root), JSON.stringify(rules));
  }
});

test('F05 T13: hook TaskCompleted con ricevuta v1 consente e passa a warn il testo esatto', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1');
  const warned = [];
  const event = { hook_event_name: 'TaskCompleted', task_subject: '[ICM:' + MANIFEST + '/s1]', task_description: '' };
  assert.equal(hook.evaluate(event, root, text => warned.push(text)), null);
  assert.deepEqual(warned, ['ICM: la fase s1 ha una ricevuta v1 (solo osservazione); ripeti il check.']);
});
test('F05 T13: hook con ricevuta v2 non chiama warn', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1')]);
  check(load(root), 's1');
  let called = 0;
  const event = { hook_event_name: 'TaskCompleted', task_subject: '[ICM:' + MANIFEST + '/s1]', task_description: '' };
  assert.equal(hook.evaluate(event, root, () => called++), null);
  assert.equal(called, 0);
});
test('F05 T13: hook con ricevuta v1 in enforce blocca senza warn', t => {
  enforce(t);
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1');
  let called = 0;
  const event = { hook_event_name: 'TaskCompleted', task_subject: '[ICM:' + MANIFEST + '/s1]', task_description: '' };
  assert.match(hook.evaluate(event, root, () => called++), /ricevuta ICM v1 senza regole/);
  assert.equal(called, 0);
});
test('F05 T13: hook senza callback warn non fallisce con ricevuta v1', t => {
  withFormal(t);
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1');
  const event = { hook_event_name: 'TaskCompleted', task_subject: '[ICM:' + MANIFEST + '/s1]', task_description: '' };
  assert.equal(hook.evaluate(event, root), null);
});
test('F05 T13: hook come processo scrive l\'avviso su stderr ed esce 0', t => {
  const root = fixture(t, [mk('s1')]);
  writeV1(root, 's1');
  const event = { hook_event_name: 'TaskCompleted', task_id: '1', task_subject: '[ICM:' + MANIFEST + '/s1]', task_description: '' };
  const r = spawnSync(process.execPath, [hookFile], { cwd: root, env: { ...process.env, CLAUDE_PROJECT_DIR: root }, input: JSON.stringify(event), encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stderr, 'ICM: la fase s1 ha una ricevuta v1 (solo osservazione); ripeti il check.\n');
});
test('F05 T13: hook come processo blocca con codice 2 la fase con input cambiato e il discendente', t => {
  const root = fixture(t);
  checkAll(root);
  write(root, 'in-s1.txt', 'cambiato');
  const run = id => spawnSync(process.execPath, [hookFile], { cwd: root, env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    input: JSON.stringify({ hook_event_name: 'TaskCompleted', task_id: '1', task_subject: '[ICM:' + MANIFEST + '/' + id + ']' }), encoding: 'utf8' });
  assert.equal(run('s1').status, 2);
  assert.equal(run('s2').status, 2);
  assert.equal(run('s3').status, 0);
});

// ---- manifest, verify e hook: ogni rifiuto ha il suo messaggio ----
const problemOf = (root, stages, over = {}) => {
  write(root, MANIFEST, JSON.stringify({ version: 1, runId: 'st-1', stages, ...over }));
  try { load(root); return null; } catch (error) { return error.message; }
};
test('F05 T13: manifest non valido', t => {
  const root = fixture(t), one = [mk('s1')], bad = 'Manifest ICM non valido.';
  for (const over of [{ version: 2 }, { runId: '' }, { runId: 'a b' }, { runId: 7 }, { runId: undefined }, { stages: [] }, { stages: { length: 1 } }, { stages: undefined }]) {
    assert.equal(problemOf(root, one, over), bad, JSON.stringify(over));
  }
  assert.equal(problemOf(root, one), null);
  assert.throws(() => loadRun(root, 'manca.json'), /File necessario assente: manca\.json/);
});

test('F05 T13: ogni campo di fase non valido ha il messaggio con il suo ID', t => {
  const root = fixture(t), of = (extra, ...before) => problemOf(root, [...before, mk('s1', extra)]);
  const verify = over => ({ verify: { ...OK, ...over } });
  for (const id of ['', 'a b', undefined, 3]) assert.equal(of({ id }), 'ID fase non valido o duplicato.');
  assert.equal(of({}, mk('s1')), 'ID fase non valido o duplicato.');
  for (const dependsOn of [undefined, 's0', ['s2'], ['s1']]) assert.equal(of({ dependsOn }), 'Dipendenze mancanti, cicliche o fuori ordine: s1');
  for (const extra of [{ inputs: undefined }, { outputs: 'x' }, { outputs: [] }, { inputs: 'x' }]) assert.equal(of(extra), 'Input/output di fase non validi.');
  assert.match(of({ outputs: ['../fuori.txt'] }), /Percorso esterno al progetto/);
  for (const extra of [{ verify: undefined }, verify({ command: 1 }), verify({ command: ' ' }), verify({ args: 'x' }), verify({ args: [1] })]) {
    assert.equal(of(extra), 'Verifica senza comando e args validi: s1');
  }
  for (const timeoutMs of [0, 600001, 1.5, '5', null]) assert.equal(of(verify({ timeoutMs })), 'timeoutMs deve essere tra 1 e 600000.');
  for (const timeoutMs of [1, 600000]) assert.equal(of(verify({ timeoutMs })), null);
  for (const profile of ['', 'a b', 5]) assert.equal(of({ profile }), 'profile di fase non valido: s1');
  assert.equal(of({ profile: 'ecc:a.b-c' }), null);
  for (const value of ['', 'a.b', 5]) assert.equal(of({ class: value }), 'class di fase non valida: s1');
  assert.equal(of({ class: 'catena-x' }), null);
});

const failing = (t, verify, extra) => {
  const root = fixture(t, [mk('s1', { verify, ...extra })]);
  let message = null;
  try { check(load(root), 's1'); } catch (error) { message = error.message; }
  return { root, message, record: readReceipt(root, 's1'), log: fs.readFileSync(path.join(root, '.icm', 'st', '.state-st-1', 's1.log'), 'utf8') };
};
const node = (code, over) => ({ command: process.execPath, args: ['-e', code], ...over });
test('F05 T13: un verify fallito, assente o troppo lento registra il motivo', t => {
  const three = failing(t, node('console.log("uscita"); console.error("errore"); process.exit(3)'));
  assert.equal(three.message, 'comando terminato con exit 3');
  assert.deepEqual([three.record.status, three.record.reason], ['fail', 'comando terminato con exit 3']);
  assert.equal(three.log, 'uscita\nerrore\n');
  assert.equal(ok(three.root, 's1').reason, 'comando terminato con exit 3');
  assert.match(failing(t, { command: 'comando-che-non-esiste', args: [] }).message, /ENOENT/);
  assert.match(failing(t, node('setTimeout(() => {}, 20000)', { timeoutMs: 100 })).message, /ETIMEDOUT/);
  assert.equal(failing(t, node('require("node:fs").appendFileSync("in-s1.txt", "x")')).message, 'Input modificati durante la verifica; ripetere.');
});

test('F05 T13: con il runner confinato l\'output restituito finisce nel log e l\'esito simulato resta segnato', t => {
  const guard = require('../.claude/routing/isolation-guard.cjs'), before = guard.confinedOrPlain, calls = [];
  t.after(() => { guard.confinedOrPlain = before; });
  guard.confinedOrPlain = () => (command, args, options) => { calls.push(options); return { status: 0, simulated: true, stdout: 'fuori ', stderr: 'dentro' }; };
  const root = fixture(t);
  check(load(root), 's1');
  assert.equal(fs.readFileSync(path.join(root, '.icm', 'st', '.state-st-1', 's1.log'), 'utf8'), 'fuori dentro');
  assert.equal(readReceipt(root, 's1').simulated, true);
  assert.deepEqual([calls[0].timeout, calls[0].windowsHide, calls[0].shell], [120000, true, false]);
});

test('F05 T13: ricevuta senza motivo o con uscita sparita', t => {
  const root = fixture(t);
  checkAll(root, ['s1']);
  fs.rmSync(path.join(root, 'out-s1.txt'));
  assert.deepEqual([ok(root, 's1').ok, ok(root, 's1').reason], [false, 'File necessario assente: out-s1.txt']);
  writeReceipt(root, 's1', { status: 'fail' });
  assert.deepEqual([ok(root, 's1').ok, ok(root, 's1').reason], [false, 'verifica fallita']);
});

test('F05 T13: hook: creazione e completamento, con run, fase o evento sconosciuti', t => {
  const root = fixture(t), ask = (hook_event_name, mark) => hook.evaluate({ hook_event_name, task_subject: mark }, root);
  assert.equal(ask('TaskCreated', `[ICM:${MANIFEST}/s1]`), null);
  assert.equal(ask('TaskCreated', `[ICM:${MANIFEST}/zz]`), `ICM: la fase zz non esiste nel run ${MANIFEST}.`);
  assert.equal(ask('TaskCreated', '[ICM:manca.json/s1]'), 'ICM: il run manca.json non esiste.');
  assert.equal(ask('TaskCreated', '[ICM:c-s1.md/s1]'), null);
  assert.equal(ask('TaskCreated', 'nessun marcatore'), null);
  assert.match(ask('TaskCompleted', `[ICM:${MANIFEST}/s1]`), /^ICM: la fase s1 non ha una ricevuta valida \(mai verificata\)/);
  assert.equal(ask('TaskCompleted', `[ICM:${MANIFEST}/zz]`), null);
  assert.equal(ask('TaskCompleted', '[ICM:manca.json/s1]'), null);
  assert.equal(ask('constructor', `[ICM:${MANIFEST}/zz]`), null);
  assert.equal(ask(undefined, `[ICM:${MANIFEST}/zz]`), null);
});

test('F05 T13: hook come processo: cartella da cwd dell\'evento o del processo, stdin illeggibile consente', t => {
  const root = fixture(t), env = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  const run = (event, cwd) => spawnSync(process.execPath, [hookFile], { cwd, env, input: typeof event === 'string' ? event : JSON.stringify(event), encoding: 'utf8' });
  const event = { hook_event_name: 'TaskCreated', task_subject: `[ICM:${MANIFEST}/zz]` };
  for (const result of [run({ ...event, cwd: root }, kit), run(event, root)]) {
    assert.deepEqual([result.status, result.stderr], [2, `ICM: la fase zz non esiste nel run ${MANIFEST}.\n`]);
  }
  assert.equal(run('{', root).status, 0);
});

test('F05 T13: un valore di regola falso, zero o vuoto è diverso da un altro e da una regola assente', t => {
  const root = fixture(t, [mk('s1', { rules: ['a.x'] })]);
  const values = [{ x: false }, { x: 0 }, { x: '' }, {}];
  const digests = values.map(a => {
    write(root, POLICY, JSON.stringify({ a, b: { y: 1 } }));
    check(load(root), 's1');
    return readReceipt(root, 's1').rules.digest;
  });
  assert.equal(new Set(digests).size, values.length);
});
