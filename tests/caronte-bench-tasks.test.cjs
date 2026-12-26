'use strict';
const test = require('node:test');
const { after } = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const kit = require('../tools/caronte-bench/tasks.cjs');

const IDS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const PROTOCOL = path.join(__dirname, '..', '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json');
const enc = (text) => zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).toString('base64');
const encAll = (files) => Object.fromEntries(Object.entries(files).map(([p, t]) => [p, enc(t)]));
const CREATED = [];
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-test-'));
  CREATED.push(dir);
  return dir;
};
after(() => {
  for (const dir of CREATED) fs.rmSync(dir, { recursive: true, force: true });
});

function fakeTask(id, patch = {}) {
  return {
    id,
    size: 'piccola',
    bProcedure: 'leggera',
    goal: `obiettivo ${id}`,
    start: encAll({ 'src/a.ts': 'export const a = 1;\n', 'src/data.json': '{}\n' }),
    regressions: encAll({ 'test/r.test.ts': 'regressione\n' }),
    oracle: encAll({ 'test/o.test.ts': 'controllo\n' }),
    reference: encAll({ 'src/a.ts': 'export const a = 2;\n' }),
    mutants: [{ id: 'm1', file: 'src/a.ts', find: enc('a = 2'), replace: enc('a = 3') }],
    ...patch,
  };
}

function fakeKit(patches = {}, spawn) {
  const dir = tmp();
  for (const id of IDS) fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(fakeTask(id, patches[id])));
  return kit.createKit(spawn ? { tasksDir: dir, spawn } : { tasksDir: dir });
}

function snapshot(dir) {
  const out = {};
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(current, entry.name), rel);
      else out[rel] = fs.readFileSync(path.join(current, entry.name), 'utf8');
    }
  };
  walk(dir, '');
  return out;
}

test('TASKS elenca gli otto lavori come nel protocollo', { skip: !fs.existsSync(PROTOCOL) }, () => {
  const protocol = JSON.parse(fs.readFileSync(PROTOCOL, 'utf8'));
  assert.equal(kit.TASKS.length, 8);
  for (const [i, task] of kit.TASKS.entries()) {
    const wanted = protocol.tasks[i];
    assert.deepEqual(task, { id: wanted.id, size: wanted.size, bProcedure: wanted.bProcedure, goal: wanted.goal });
  }
  assert.deepEqual(kit.TASKS.map((t) => t.id), IDS);
});

test('TASKS riporta soltanto i quattro campi pubblici', () => {
  const k = fakeKit();
  assert.deepEqual(k.TASKS[2], { id: 'T3', size: 'piccola', bProcedure: 'leggera', goal: 'obiettivo T3' });
});

test('decode inverte la codifica gzip base64', () => {
  assert.equal(kit.decode(enc('àé\nx')), 'àé\nx');
});

test('applyPatch sostituisce una sola occorrenza', () => {
  assert.equal(kit.applyPatch('uno due tre', 'due', 'DUE'), 'uno DUE tre');
});

test('applyPatch rifiuta zero o più occorrenze', () => {
  assert.throws(() => kit.applyPatch('abc', 'x', 'y'), { message: 'patch non applicabile: 0 occorrenze' });
  assert.throws(() => kit.applyPatch('xx', 'x', 'y'), { message: 'patch non applicabile: 2 occorrenze' });
});

test('cleanEnv toglie solo le variabili di Node che alterano i test', () => {
  const out = kit.cleanEnv({
    NODE_OPTIONS: '1',
    NODE_V8_COVERAGE: '2',
    NODE_TEST: '3',
    NODE_TEST_CONTEXT: '4',
    NODE_OPTIONS2: '5',
    XNODE_TEST: '6',
    NODE_TES: '7',
    PATH: '/bin',
  });
  assert.deepEqual(out, { NODE_OPTIONS2: '5', XNODE_TEST: '6', NODE_TES: '7', PATH: '/bin' });
});

test('buildNodeArgs sceglie i flag in base al supporto TypeScript', () => {
  assert.deepEqual(kit.buildNodeArgs({ typescript: 'strip' }), ['--no-warnings']);
  assert.deepEqual(kit.buildNodeArgs({ typescript: false }), ['--experimental-strip-types', '--no-warnings']);
  assert.deepEqual(kit.nodeArgs, kit.buildNodeArgs(process.features));
});

test('freezeDigest è una sha256 stabile', () => {
  const a = fakeKit().freezeDigest();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(fakeKit().freezeDigest(), a);
});

test('freezeDigest ignora CRLF e ordine delle chiavi', () => {
  const base = fakeKit().freezeDigest();
  const crlf = fakeKit({ T1: { start: encAll({ 'src/a.ts': 'export const a = 1;\r\n', 'src/data.json': '{}\r\n' }) } }).freezeDigest();
  const reordered = fakeKit({ T1: { start: encAll({ 'src/data.json': '{}\n', 'src/a.ts': 'export const a = 1;\n' }) } }).freezeDigest();
  assert.equal(crlf, base);
  assert.equal(reordered, base);
});

test('freezeDigest cambia con ogni campo di ogni lavoro', () => {
  const base = fakeKit().freezeDigest();
  const changes = [
    { id: 'Tx' },
    { size: 'grande' },
    { bProcedure: 'catena' },
    { goal: 'altro' },
    { start: encAll({ 'src/a.ts': 'x' }) },
    { regressions: encAll({ 'test/r.test.ts': 'x' }) },
    { oracle: encAll({ 'test/o.test.ts': 'x' }) },
    { reference: encAll({ 'src/a.ts': 'x' }) },
    { mutants: [{ id: 'm2', file: 'src/a.ts', find: enc('a = 2'), replace: enc('a = 3') }] },
    { mutants: [{ id: 'm1', file: 'src/b.ts', find: enc('a = 2'), replace: enc('a = 3') }] },
    { mutants: [{ id: 'm1', file: 'src/a.ts', find: enc('a = 22'), replace: enc('a = 3') }] },
    { mutants: [{ id: 'm1', file: 'src/a.ts', find: enc('a = 2'), replace: enc('a = 4') }] },
  ];
  for (const change of changes) {
    assert.notEqual(fakeKit({ T8: change }).freezeDigest(), base, JSON.stringify(Object.keys(change)));
  }
});

test('writeWorkspace scrive avvio, regressioni e package.json', () => {
  const dir = path.join(tmp(), 'nuovo', 'ws');
  fakeKit().writeWorkspace('T4', dir);
  assert.deepEqual(snapshot(dir), {
    'src/a.ts': 'export const a = 1;\n',
    'src/data.json': '{}\n',
    'test/r.test.ts': 'regressione\n',
    'package.json': '{"type":"module"}\n',
  });
});

test('writeWorkspace funziona su una cartella già esistente', () => {
  const dir = tmp();
  fakeKit().writeWorkspace('T1', dir);
  assert.equal(fs.readFileSync(path.join(dir, 'src', 'a.ts'), 'utf8'), 'export const a = 1;\n');
});

test('oracleFiles restituisce percorso e contenuto', () => {
  assert.deepEqual(fakeKit().oracleFiles('T2'), [{ path: 'test/o.test.ts', content: 'controllo\n' }]);
});

function fakeSpawn(statusFor = () => 0) {
  const calls = [];
  const spawn = (cmd, args, options) => {
    calls.push({ cmd, args, options, files: snapshot(options.cwd) });
    return { status: statusFor(calls.length, args, options) };
  };
  return { calls, spawn };
}

test('verifyTask lancia in ordine caricamento, oracolo, regressioni, riferimento e mutanti', () => {
  const tmpDir = tmp();
  const { calls, spawn } = fakeSpawn((n) => [0, 1, 0, 1, 1][n - 1]);
  const k = fakeKit({}, spawn);
  const result = k.verifyTask('T5', { tmpDir });
  assert.equal(calls.length, 5);
  const [load, startOracle, startRegr, ref, mutant] = calls;
  const file = (...p) => require('node:url').pathToFileURL(path.join(tmpDir, 'start', ...p)).href;
  assert.deepEqual(load.args, [
    ...kit.nodeArgs,
    '--input-type=module',
    '-e',
    'for (const f of process.argv.slice(1)) await import(f);',
    file('src', 'a.ts'),
  ]);
  assert.deepEqual(startOracle.args, [...kit.nodeArgs, '--test', 'test/o.test.ts']);
  assert.deepEqual(startRegr.args, [...kit.nodeArgs, '--test', 'test/r.test.ts']);
  assert.deepEqual(ref.args, [...kit.nodeArgs, '--test', 'test/r.test.ts', 'test/o.test.ts']);
  assert.deepEqual(mutant.args, [...kit.nodeArgs, '--test', 'test/o.test.ts']);
  assert.deepEqual(
    calls.map((c) => c.options.cwd),
    [
      path.join(tmpDir, 'start'),
      path.join(tmpDir, 'start'),
      path.join(tmpDir, 'start'),
      path.join(tmpDir, 'ref'),
      path.join(tmpDir, 'mut-m1'),
    ],
  );
  assert.deepEqual(result, { startLoads: true, startRed: true, regressionsGreenOnStart: true, referenceGreen: false, mutants: [{ id: 'm1', red: true }] });
});

test('verifyTask passa a spawn comando e opzioni esatti', () => {
  const { calls, spawn } = fakeSpawn();
  fakeKit({}, spawn).verifyTask('T1', { tmpDir: tmp() });
  for (const call of calls) {
    assert.equal(call.cmd, process.execPath);
    assert.deepEqual(Object.keys(call.options).sort(), ['cwd', 'env', 'shell', 'timeout']);
    assert.equal(call.options.shell, false);
    assert.equal(call.options.timeout, 60000);
    assert.deepEqual(call.options.env, kit.cleanEnv(process.env));
  }
});

test('verifyTask: spawn con status 0 su tutto dà esito atteso', () => {
  const { spawn } = fakeSpawn(() => 0);
  const result = fakeKit({}, spawn).verifyTask('T1', { tmpDir: tmp() });
  assert.deepEqual(result, { startLoads: true, startRed: false, regressionsGreenOnStart: true, referenceGreen: true, mutants: [{ id: 'm1', red: false }] });
});

test('verifyTask: uno status diverso da zero vale rosso', () => {
  const { spawn } = fakeSpawn(() => 1);
  const result = fakeKit({}, spawn).verifyTask('T1', { tmpDir: tmp() });
  assert.deepEqual(result, { startLoads: false, startRed: true, regressionsGreenOnStart: false, referenceGreen: false, mutants: [{ id: 'm1', red: true }] });
});

test('verifyTask prepara le cartelle con i file giusti', () => {
  const { calls, spawn } = fakeSpawn();
  fakeKit({}, spawn).verifyTask('T1', { tmpDir: tmp() });
  const startFiles = {
    'src/a.ts': 'export const a = 1;\n',
    'src/data.json': '{}\n',
    'test/r.test.ts': 'regressione\n',
    'test/o.test.ts': 'controllo\n',
    'package.json': '{"type":"module"}\n',
  };
  assert.deepEqual(calls[0].files, startFiles);
  assert.deepEqual(calls[3].files, { ...startFiles, 'src/a.ts': 'export const a = 2;\n' });
  assert.deepEqual(calls[4].files, { ...startFiles, 'src/a.ts': 'export const a = 3;\n' });
});

test('verifyTask carica solo i file .ts dell\'avvio', () => {
  const { calls, spawn } = fakeSpawn();
  const start = encAll({ 'src/a.ts': 'a', 'src/b.ts': 'b', 'src/c.json': 'c', 'src/ts': 'd', 'src/x.tsx': 'e' });
  fakeKit({ T1: { start } }, spawn).verifyTask('T1', { tmpDir: tmp() });
  const urls = calls[0].args.slice(kit.nodeArgs.length + 3);
  assert.equal(urls.length, 2);
  assert.ok(urls[0].endsWith('/src/a.ts'));
  assert.ok(urls[1].endsWith('/src/b.ts'));
});

test('verifyTask esegue ogni mutante nella sua cartella', () => {
  const { calls, spawn } = fakeSpawn();
  const mutants = ['m1', 'm2'].map((id, i) => ({ id, file: 'src/a.ts', find: enc('a = 2'), replace: enc(`a = ${i + 7}`) }));
  const result = fakeKit({ T1: { mutants } }, spawn).verifyTask('T1', { tmpDir: tmp() });
  assert.equal(calls.length, 6);
  assert.deepEqual(result.mutants.map((m) => m.id), ['m1', 'm2']);
  assert.equal(calls[4].files['src/a.ts'], 'export const a = 7;\n');
  assert.equal(calls[5].files['src/a.ts'], 'export const a = 8;\n');
});

test('verifyTask segnala un mutante non applicabile', () => {
  const mutants = [{ id: 'm1', file: 'src/a.ts', find: enc('assente'), replace: enc('x') }];
  const { spawn } = fakeSpawn();
  assert.throws(() => fakeKit({ T1: { mutants } }, spawn).verifyTask('T1', { tmpDir: tmp() }), /0 occorrenze/);
});

// Controlli sui lavori reali

const decodeFiles = (map) => Object.fromEntries(Object.entries(map).map(([p, b64]) => [p, kit.decode(b64)]));
const rawTask = (id) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'caronte-bench', 'tasks', `${id}.json`), 'utf8'));
const FORBIDDEN_NAME = /oracle|oracolo|reference|riferimento|mutant/i;
const asserts = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 20 && /assert/.test(l));

test('ogni lavoro reale ha schema, mutanti e oracolo completi', () => {
  for (const id of IDS) {
    const raw = rawTask(id);
    assert.equal(raw.id, id);
    assert.ok(raw.mutants.length >= 5 && raw.mutants.length <= 8, `${id}: mutanti ${raw.mutants.length}`);
    assert.deepEqual(Object.keys(raw.oracle), ['test/hidden.oracle.test.ts']);
    assert.ok(Object.keys(raw.regressions).length >= 1);
    assert.ok(kit.oracleFiles(id).length === 1);
  }
});

test('lo spazio di lavoro reale non contiene oracolo, riferimento o indizi', () => {
  for (const id of IDS) {
    const dir = tmp();
    kit.writeWorkspace(id, dir);
    const files = snapshot(dir);
    for (const [rel, content] of Object.entries(files)) {
      assert.doesNotMatch(rel, FORBIDDEN_NAME, `${id} ${rel}`);
      assert.doesNotMatch(rel, /(^|\/)(\.claude|CLAUDE\.md|AGENTS\.md|\.cursor|\.mcp\.json)/, `${id} ${rel}`);
      assert.doesNotMatch(content, FORBIDDEN_NAME, `${id} ${rel}`);
      assert.doesNotMatch(content, /\/\/.*(difett|bug|nascost)/i, `${id} ${rel}`);
    }
    assert.equal(files['package.json'], '{"type":"module"}\n');
    assert.ok(Object.keys(files).some((f) => f.startsWith('test/')));
    for (const oracle of kit.oracleFiles(id)) assert.equal(files[oracle.path], undefined);
  }
});

test('le righe di verifica dell\'oracolo non compaiono altrove', () => {
  const own = [fs.readFileSync(path.join(__dirname, '..', 'tools', 'caronte-bench', 'tasks.cjs'), 'utf8'), fs.readFileSync(__filename, 'utf8')];
  for (const id of IDS) {
    const lines = kit.oracleFiles(id).flatMap((f) => asserts(f.content));
    assert.ok(lines.length >= 3, `${id}: righe ${lines.length}`);
    const raw = rawTask(id);
    const dir = tmp();
    kit.writeWorkspace(id, dir);
    const jsons = IDS.map((j) => fs.readFileSync(path.join(__dirname, '..', 'tools', 'caronte-bench', 'tasks', `${j}.json`), 'utf8'));
    const others = [...Object.values(snapshot(dir)), ...Object.values(decodeFiles(raw.start)), ...Object.values(decodeFiles(raw.regressions)), ...jsons, ...own];
    for (const line of lines) {
      for (const text of others) assert.ok(!text.includes(line), `${id}: ${line}`);
    }
  }
});

test('verifyTask reale su T6: quattro condizioni vere e mutanti rossi', () => {
  const dir = tmp();
  const result = kit.verifyTask('T6', { tmpDir: dir });
  assert.equal(result.startLoads, true);
  assert.equal(result.startRed, true);
  assert.equal(result.regressionsGreenOnStart, true);
  assert.equal(result.referenceGreen, true);
  assert.ok(result.mutants.length >= 5);
  assert.deepEqual(result.mutants.filter((m) => !m.red), []);
});
