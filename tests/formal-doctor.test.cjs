'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const real = path.resolve(__dirname, '..');
const { diagnose, render } = require('../.claude/routing/formal/doctor.cjs');
const audit = require('../.claude/routing/formal/audit.cjs');
const { FIELDS, policyDigest } = require('../.claude/routing/formal/config.cjs');
const { main } = require('../formal-cli.cjs');

const USAGE = 'Uso: caronte formal doctor|budget [--json], oppure caronte formal plan <plan.dag.json|run.json> [--json]';
const Z3_OK = { file: 'x', version: '1', sha256: 'a' };
const INSTALL = 'node tools/formal-tools/formal-tools.cjs install';

function temporary(t, prefix) {
  const p = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
};
const hostPolicy = (home, value) => writeJson(path.join(home, '.caronte', 'formal', 'policy.json'), value);
const localPolicy = (root, value) => writeJson(path.join(root, '.claude', 'formal.local.json'), value);
// Radice temporanea con il kit formale copiato e HOME separata.
function workspace(t) {
  const root = temporary(t, 'formal-root-'), home = temporary(t, 'formal-home-');
  fs.cpSync(path.join(real, '.claude', 'routing', 'formal'), path.join(root, '.claude', 'routing', 'formal'), { recursive: true, dereference: true });
  fs.copyFileSync(path.join(real, '.claude', 'routing', 'state.cjs'), path.join(root, '.claude', 'routing', 'state.cjs'));
  return { root, home };
}
function run(args, options) {
  const lines = { out: [], err: [] };
  const code = main(args, { ...options, out: line => lines.out.push(line), err: line => lines.err.push(line) });
  return { code, ...lines };
}
const defaults = () => Object.fromEntries(Object.entries(FIELDS).map(([name, field]) => [name, field.fallback]));
const none = () => false;

test('F02 doctor: osservazione senza policy, render completo riga per riga', t => {
  const { root, home } = workspace(t);
  const report = diagnose({ root, env: {}, home, exists: none });
  assert.equal(report.ok, true);
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.adapters, []);
  assert.deepEqual(report.capabilities, { planner: false, strumenti: false, z3: 'mancante' });
  assert.equal(report.digest, policyDigest({ schemaVersion: 1, ...defaults() }, '1'));
  assert.deepEqual(render(report).split('\n'), [
    'Modalità effettiva: osservazione (host: assente, locale: assente)',
    'Digest della policy: ' + report.digest,
    'Planner TLA+/Z3: obbligatorio, non ancora disponibile in questa versione',
    'Strumenti formali: non installati; comando: ' + INSTALL,
    'Z3: mancante, nessun piano può essere dimostrato',
    'Controlli collegati agli hook: nessuno',
    'Policy host assente: uso i valori predefiniti in osservazione',
    'Scrittura protetta: negata (' + report.writeGate.code + '); verificatori: Z3',
  ]);
});

test('F02 doctor: enforce con tutto presente è ok', t => {
  const { root, home } = workspace(t);
  hostPolicy(home, { schemaVersion: 1, mode: 'enforce' });
  const report = diagnose({ root, env: {}, home, exists: () => true, z3: Z3_OK });
  assert.equal(report.ok, true);
  assert.equal(report.mode, 'enforce');
  assert.deepEqual(report.missing, []);
  const lines = render(report).split('\n');
  assert.equal(lines[0], 'Modalità effettiva: blocco (host: valida, locale: assente)');
  assert.equal(lines[2], 'Planner TLA+/Z3: obbligatorio, disponibile');
  assert.equal(lines[3], 'Strumenti formali: installati');
  assert.equal(lines[4], 'Z3: verificato');
  assert.equal(lines.length, 7);
});

test('F02 doctor: enforce senza planner o senza strumenti', t => {
  const { root, home } = workspace(t);
  hostPolicy(home, { schemaVersion: 1, mode: 'enforce' });
  const toolsFile = path.join(root, 'tools', 'formal-tools', 'formal-tools.cjs');
  const noPlanner = diagnose({ root, env: {}, home, z3: Z3_OK, exists: file => file !== path.join(root, '.claude', 'routing', 'formal', 'planner.cjs') });
  assert.deepEqual(noPlanner.missing, ['planner']);
  assert.equal(noPlanner.ok, false);
  const noTools = diagnose({ root, env: {}, home, z3: Z3_OK, exists: file => file !== toolsFile });
  assert.deepEqual(noTools.missing, ['strumenti formali']);
  const nothing = diagnose({ root, env: {}, home, z3: Z3_OK, exists: none });
  assert.deepEqual(nothing.missing, ['planner', 'strumenti formali']);
  assert.match(render(nothing), /\nRequisito attivo assente: planner \(modalità enforce\)\nRequisito attivo assente: strumenti formali \(modalità enforce\)/);
});

test('F02 doctor: enforce con policy host assente', t => {
  const { root, home } = workspace(t);
  localPolicy(root, { schemaVersion: 1, mode: 'enforce' });
  const report = diagnose({ root, env: {}, home, exists: () => true, z3: Z3_OK });
  assert.equal(report.ok, false);
  assert.equal(report.mode, 'enforce');
  assert.deepEqual(report.missing, ['policy host']);
  const lines = render(report).split('\n');
  assert.equal(lines[0], 'Modalità effettiva: blocco (host: assente, locale: valida)');
  assert.equal(lines[6], 'Policy host assente: uso i valori predefiniti');
  assert.equal(lines[7], 'Requisito attivo assente: policy host (modalità enforce)');
  const all = diagnose({ root, env: {}, home, exists: none });
  assert.deepEqual(all.missing, ['planner', 'strumenti formali', 'Z3', 'policy host']);
});

test('F02 doctor: Z3 mancante o alterato blocca in enforce', t => {
  const { root, home } = workspace(t);
  hostPolicy(home, { schemaVersion: 1, mode: 'enforce' });
  const states = [
    [Z3_OK, 'verificato', [], 'Z3: verificato'],
    [{ code: 'FV_Z3_MISSING' }, 'mancante', ['Z3'], 'Z3: mancante, nessun piano può essere dimostrato'],
    [{ code: 'FV_Z3_ALTERED' }, 'alterato', ['Z3'], 'Z3: alterato, nessun piano può essere dimostrato'],
  ];
  for (const [z3, state, missing, line] of states) {
    const report = diagnose({ root, env: {}, home, exists: () => true, z3 });
    assert.equal(report.capabilities.z3, state);
    assert.deepEqual(report.missing, missing);
    assert.equal(report.ok, missing.length === 0);
    const lines = render(report).split('\n');
    assert.equal(lines[4], line);
    if (missing.length) assert.equal(lines[lines.length - 2], 'Requisito attivo assente: Z3 (modalità enforce)');
  }
  const observe = diagnose({ root, env: {}, home: temporary(t, 'formal-home-'), exists: () => true, z3: { code: 'FV_Z3_ALTERED' } });
  assert.deepEqual(observe.missing, []);
  assert.equal(observe.ok, true);
});

test('F02 doctor: in osservazione i requisiti assenti non pesano', t => {
  const { root, home } = workspace(t);
  hostPolicy(home, { schemaVersion: 1 });
  const report = diagnose({ root, env: {}, home, exists: none });
  assert.equal(report.ok, true);
  assert.deepEqual(report.missing, []);
});

test('F02 doctor: messaggi esatti per ogni codice in observe ed enforce', () => {
  const base = { source: { host: 'valida', local: 'valida' }, digest: 'd', capabilities: { planner: true, strumenti: true, z3: 'verificato' }, adapters: [], missing: [] };
  const line = (mode, item) => render({ ...base, mode, diagnostics: [item] }).split('\n')[6];
  const cases = [
    ['FV_CONFIG_PARSE', '', 'file illeggibile o JSON non valido'],
    ['FV_CONFIG_DUPLICATE', 'maxTasks', 'chiave ripetuta «maxTasks»'],
    ['FV_CONFIG_VERSION', 'schemaVersion', 'schemaVersion mancante o non supportata'],
    ['FV_CONFIG_UNKNOWN_KEY', 'planer', 'campo sconosciuto «planer»'],
    ['FV_CONFIG_TYPE', 'maxTasks', 'tipo sbagliato per «maxTasks»'],
    ['FV_CONFIG_RANGE', 'maxTasks', 'valore non ammesso per «maxTasks»'],
    ['FV_CONFIG_LIMIT', '', 'file troppo grande o troppo annidato'],
    ['FV_IDENTITY', 'policy host', 'il percorso deve essere assoluto e fuori dal repository'],
  ];
  for (const [code, field, text] of cases) {
    for (const [source, label] of [['host', 'Policy host'], ['locale', 'Configurazione locale']]) {
      const item = { code, field, source };
      assert.equal(line('observe', item), label + ': ' + text + ' (' + code + '), ignorato in osservazione', code);
      assert.equal(line('enforce', item), label + ': ' + text + ' (' + code + '), operazioni protette negate', code);
    }
  }
  const looser = { code: 'FV_CONFIG_LOOSER', field: 'maxTasks', source: 'locale', used: 32 };
  const expected = 'Valore locale meno restrittivo dell\'host per maxTasks: uso 32';
  assert.equal(line('observe', looser), expected);
  assert.equal(line('enforce', looser), expected);
  const missing = { code: 'FV_POLICY_MISSING', field: '', source: 'host' };
  assert.equal(line('observe', missing), 'Policy host assente: uso i valori predefiniti in osservazione');
  assert.equal(line('enforce', missing), 'Policy host assente: uso i valori predefiniti');
});

test('F02 doctor: diagnosi reali da file locale e host', t => {
  const { root, home } = workspace(t);
  hostPolicy(home, { schemaVersion: 1, maxTasks: 10 });
  localPolicy(root, { schemaVersion: 1, planer: 'required', maxTasks: 50 });
  const report = diagnose({ root, env: {}, home, exists: none });
  assert.equal(report.effective.maxTasks, 10);
  assert.deepEqual(render(report).split('\n').slice(6, -1), [
    'Configurazione locale: campo sconosciuto «planer» (FV_CONFIG_UNKNOWN_KEY), ignorato in osservazione',
    'Valore locale meno restrittivo dell\'host per maxTasks: uso 10',
  ]);
});

test('F02 doctor: render con adattatori, strumenti e planner disponibili', () => {
  const report = {
    mode: 'enforce', source: { host: 'valida', local: 'assente' }, digest: 'abc', capabilities: { planner: true, strumenti: true, z3: 'verificato' },
    adapters: ['a', 'b'], diagnostics: [], missing: ['planner'],
  };
  assert.deepEqual(render(report).split('\n'), [
    'Modalità effettiva: blocco (host: valida, locale: assente)',
    'Digest della policy: abc',
    'Planner TLA+/Z3: obbligatorio, disponibile',
    'Strumenti formali: installati',
    'Z3: verificato',
    'Controlli collegati agli hook: a, b',
    'Requisito attivo assente: planner (modalità enforce)',
  ]);
  assert.match(render({ ...report, mode: 'off' }), /^Modalità effettiva: disattivata/);
});

test('F02 doctor: CARONTE_FORMAL_TOOLS è rispettato', t => {
  const { root, home } = workspace(t);
  const custom = path.join(temporary(t, 'formal-tools-'), 'strumenti');
  const standard = path.join(home, '.caronte', 'formal-tools');
  const toolsFile = path.join(root, 'tools', 'formal-tools', 'formal-tools.cjs');
  const only = dir => file => file === toolsFile || file === dir;
  assert.equal(diagnose({ root, env: { CARONTE_FORMAL_TOOLS: custom }, home, exists: only(custom) }).capabilities.strumenti, true);
  assert.equal(diagnose({ root, env: { CARONTE_FORMAL_TOOLS: custom }, home, exists: only(standard) }).capabilities.strumenti, false);
  assert.equal(diagnose({ root, env: {}, home, exists: only(standard) }).capabilities.strumenti, true);
  assert.equal(diagnose({ root, env: {}, home, exists: only(custom) }).capabilities.strumenti, false);
});

test('F02 doctor: CARONTE_FORMAL_POLICY non seleziona la policy host', t => {
  const { root, home } = workspace(t);
  const file = path.join(temporary(t, 'formal-host-'), 'policy.json');
  writeJson(file, { schemaVersion: 1, maxTasks: 7 });
  const report = diagnose({ root, env: { CARONTE_FORMAL_POLICY: file }, home, exists: none });
  assert.equal(report.source.host, 'assente');
  assert.equal(report.effective.maxTasks, 32);
});

test('F02 CLI: osservazione, uscita 0 e testo del render', t => {
  const { root, home } = workspace(t);
  const result = run(['doctor'], { root, env: {}, home });
  assert.equal(result.code, 0);
  assert.deepEqual(result.err, []);
  assert.equal(result.out.length, 1);
  assert.equal(result.out[0], render(diagnose({ root, env: {}, home })));
});

test('F02 CLI: enforce con tutto presente esce 0, senza strumenti esce 1', t => {
  const { root, home } = workspace(t);
  hostPolicy(home, { schemaVersion: 1, mode: 'enforce' });
  const tools = temporary(t, 'formal-tools-');
  fs.cpSync(path.join(real, 'tools', 'formal-tools'), path.join(root, 'tools', 'formal-tools'), { recursive: true, dereference: true });
  const z3File = path.join(tools, 'z3');
  fs.writeFileSync(z3File, 'finto');
  const sha256 = require('node:crypto').createHash('sha256').update(fs.readFileSync(z3File)).digest('hex');
  writeJson(path.join(tools, 'manifest.json'), { z3: { version: '1', path: 'z3', sha256 } });
  const present = run(['doctor'], { root, env: { CARONTE_FORMAL_TOOLS: tools }, home });
  assert.equal(present.code, 0);
  assert.equal(present.out.length, 1);
  const absent = run(['doctor'], { root, env: { CARONTE_FORMAL_TOOLS: path.join(tools, 'manca') }, home });
  assert.equal(absent.code, 1);
  assert.match(absent.out[0], /Requisito attivo assente: strumenti formali \(modalità enforce\)\nRequisito attivo assente: Z3 \(modalità enforce\)/);
});

test('F02 CLI: enforce senza planner, strumenti e policy host esce 1', t => {
  const { root, home } = workspace(t);
  localPolicy(root, { schemaVersion: 1, mode: 'enforce' });
  fs.rmSync(path.join(root, '.claude', 'routing', 'formal', 'planner.cjs'));
  const result = run(['doctor'], { root, env: { CARONTE_FORMAL_TOOLS: path.join(home, 'manca') }, home });
  assert.equal(result.code, 1);
  const report = JSON.parse(run(['doctor', '--json'], { root, env: { CARONTE_FORMAL_TOOLS: path.join(home, 'manca') }, home }).out[0]);
  assert.deepEqual(report.missing, ['planner', 'strumenti formali', 'Z3', 'policy host']);
});

test('F02 CLI: --json stampa il report', t => {
  const { root, home } = workspace(t);
  const result = run(['doctor', '--json'], { root, env: {}, home });
  assert.equal(result.code, 0);
  assert.equal(result.out.length, 1);
  assert.equal(result.out[0], JSON.stringify(diagnose({ root, env: {}, home }), null, 2));
  const report = JSON.parse(result.out[0]);
  assert.equal(report.ok, true);
  assert.equal(report.mode, 'observe');
});

test('F02 CLI: uso errato esce 2', t => {
  const { root, home } = workspace(t);
  for (const args of [[], ['x'], ['doctor', '--x'], ['doctor', '--json', 'extra'], ['doctor', 'extra'], ['--json']]) {
    const result = run(args, { root, env: {}, home });
    assert.equal(result.code, 2, args.join(' '));
    assert.deepEqual(result.err, [USAGE]);
    assert.deepEqual(result.out, []);
  }
});

test('F02 CLI: kit formale mancante esce 1', t => {
  const root = temporary(t, 'formal-vuoto-');
  const result = run(['doctor'], { root, env: {}, home: root });
  assert.equal(result.code, 1);
  assert.deepEqual(result.err, ['Kit formale non installato: .claude/routing/formal/ mancante']);
  assert.deepEqual(result.out, []);
});

test('F02 CLI: caronte.cjs formal doctor --json come processo figlio', t => {
  const { root, home } = workspace(t);
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.CARONTE_FORMAL_POLICY;
  delete env.CARONTE_FORMAL_TOOLS;
  const child = spawnSync(process.execPath, [path.join(real, 'caronte.cjs'), 'formal', 'doctor', '--json'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  const report = JSON.parse(child.stdout);
  assert.equal(report.mode, 'observe');
  assert.equal(report.ok, true);
  assert.equal(report.source.host, 'assente');
  const bad = spawnSync(process.execPath, [path.join(real, 'caronte.cjs'), 'formal', 'x'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.equal(bad.stderr.trim(), USAGE);
  assert.equal(bad.stdout, '');
});

// ---- audit ----
const decision = { historical: 'allow', formal: 'deny', final: 'deny', divergence: true, ruleId: 'R-ID-01', reasonCode: 'FV_IDENTITY' };
const context = { now: new Date('2026-12-26T10:00:00.000Z'), event: 'PreToolUse', mode: 'observe', policyDigest: 'abc', salt: 'salt1', session: 'sess1' };
const RECORD_KEYS = ['v', 'ts', 'kind', 'event', 'mode', 'historical', 'formal', 'final', 'divergence', 'ruleId', 'reasonCode', 'policyDigest', 'sessionRef'];

test('F02 audit: buildRecord esatto con sessione', () => {
  const record = audit.buildRecord('decision', decision, context);
  assert.deepEqual(record, {
    v: 1, ts: '2026-12-26T10:00:00.000Z', kind: 'decision', event: 'PreToolUse', mode: 'observe',
    historical: 'allow', formal: 'deny', final: 'deny', divergence: true, ruleId: 'R-ID-01', reasonCode: 'FV_IDENTITY',
    policyDigest: 'abc', sessionRef: 'f73a6b89e8f76054',
  });
  assert.deepEqual(Object.keys(record), RECORD_KEYS);
  assert.equal(audit.sessionRef('salt1', 'sess1'), 'f73a6b89e8f76054');
});

test('F02 audit: buildRecord senza sessione', () => {
  for (const session of [undefined, null, '']) {
    const record = audit.buildRecord('decision', decision, { ...context, session });
    assert.equal(record.sessionRef, null);
    assert.deepEqual(Object.keys(record), RECORD_KEYS);
  }
});

test('F02 audit: emit scrive il file del giorno e accoda', t => {
  const dir = path.join(temporary(t, 'formal-audit-'), 'a', 'b');
  const first = audit.buildRecord('decision', decision, { ...context, now: new Date('2026-12-26T23:59:59.000Z') });
  const second = audit.buildRecord('decision', decision, { ...context, now: new Date('2026-12-26T00:00:00.000Z') });
  const next = audit.buildRecord('decision', decision, { ...context, now: new Date('2026-12-27T00:00:00.000Z') });
  assert.deepEqual(audit.emit(dir, first), { ok: true, code: null });
  assert.deepEqual(audit.emit(dir, second), { ok: true, code: null });
  assert.deepEqual(audit.emit(dir, next), { ok: true, code: null });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['audit-2026-12-26.jsonl', 'audit-2026-12-27.jsonl']);
  const lines = fs.readFileSync(path.join(dir, 'audit-2026-12-26.jsonl'), 'utf8').split('\n');
  assert.equal(lines.pop(), '');
  assert.deepEqual(lines.map(line => JSON.parse(line)), [first, second]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'audit-2026-12-27.jsonl'), 'utf8')), next);
});

test('F02 audit: campo estraneo o oggetto dà FV_AUDIT_FIELD', t => {
  const dir = path.join(temporary(t, 'formal-audit-'), 'log');
  const record = audit.buildRecord('decision', decision, context);
  for (const bad of [{ ...record, extra: 'x' }, { ...record, formal: { a: 1 } }, { ...record, ruleId: ['x'] }]) {
    assert.deepEqual(audit.emit(dir, bad), { ok: false, code: 'FV_AUDIT_FIELD' });
  }
  assert.equal(fs.existsSync(dir), false);
});

test('F02 audit: limite di 1024 byte esatti', t => {
  const dir = path.join(temporary(t, 'formal-audit-'), 'log');
  const record = audit.buildRecord('decision', decision, context);
  const size = candidate => Buffer.byteLength(JSON.stringify(candidate) + '\n');
  const pad = target => ({ ...record, reasonCode: 'a'.repeat(target - size({ ...record, reasonCode: '' })) });
  assert.equal(audit.MAX_RECORD_BYTES, 1024);
  const exact = pad(1024), over = pad(1025);
  assert.equal(size(exact), 1024);
  assert.equal(size(over), 1025);
  assert.deepEqual(audit.emit(dir, over), { ok: false, code: 'FV_AUDIT_LIMIT' });
  assert.equal(fs.existsSync(dir), false);
  assert.deepEqual(audit.emit(dir, exact), { ok: true, code: null });
  assert.equal(fs.statSync(path.join(dir, 'audit-2026-12-26.jsonl')).size, 1024);
});

test('F02 audit: percorso non scrivibile dà FV_AUDIT_IO senza eccezioni', t => {
  const file = path.join(temporary(t, 'formal-audit-'), 'file');
  fs.writeFileSync(file, 'x');
  const record = audit.buildRecord('decision', decision, context);
  assert.deepEqual(audit.emit(path.join(file, 'sub'), record), { ok: false, code: 'FV_AUDIT_IO' });
  assert.deepEqual(audit.emit(file, record), { ok: false, code: 'FV_AUDIT_IO' });
});

test('F02 audit: prune ai bordi', t => {
  const dir = temporary(t, 'formal-audit-');
  const now = new Date('2026-12-26T12:00:00.000Z');
  const old = ['audit-2026-12-10.jsonl', 'audit-2026-12-11.jsonl'];
  const kept = ['audit-2026-12-12.jsonl', 'audit-2026-12-13.jsonl', 'audit-2026-12-26.jsonl'];
  const foreign = ['audit-2026-01-01.txt', 'notes.jsonl', 'audit-2026-1-1.jsonl', 'audit-2026-01-01.jsonl.bak', 'x-audit-2026-01-01.jsonl'];
  for (const name of [...old, ...kept, ...foreign]) fs.writeFileSync(path.join(dir, name), 'x');
  const result = audit.prune(dir, 14, now);
  assert.equal(result.ok, true);
  assert.deepEqual(result.removed.sort(), old);
  assert.deepEqual(fs.readdirSync(dir).sort(), [...kept, ...foreign].sort());
});

test('F02 audit: prune con cartella assente o file', t => {
  const base = temporary(t, 'formal-audit-');
  const now = new Date('2026-12-26T12:00:00.000Z');
  assert.deepEqual(audit.prune(path.join(base, 'manca'), 14, now), { ok: true, removed: [] });
  const file = path.join(base, 'file');
  fs.writeFileSync(file, 'x');
  assert.deepEqual(audit.prune(file, 14, now), { ok: false, removed: [] });
});

test('F02 audit: readSalt crea 64 esadecimali e li riusa', t => {
  const home = temporary(t, 'formal-home-');
  const salt = audit.readSalt(home);
  assert.match(salt, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(path.join(home, '.caronte', 'formal', 'audit.salt'), 'utf8'), salt);
  assert.equal(audit.readSalt(home), salt);
  assert.notEqual(audit.readSalt(temporary(t, 'formal-home-')), salt);
});

// ---- caronte.cjs: smistamento dei comandi (solo processi figli, mai un install-project vero) ----
const CLI_USAGE_START = 'Usage: caronte install-project';
function cli(t, args, file = path.join(real, 'caronte.cjs')) {
  const cwd = temporary(t, 'caronte-cli-'), home = temporary(t, 'caronte-cli-home-');
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  return spawnSync(process.execPath, [file, ...args], { cwd, env, encoding: 'utf8' });
}

test('caronte.cjs main: aiuto su stdout con uscita 0 e stderr vuoto', t => {
  for (const args of [[], ['--help'], ['-h'], ['install-project', '--help'], ['install-project', '-h'], ['install-project', '--dry-run', '--help']]) {
    const child = cli(t, args);
    const label = JSON.stringify(args);
    assert.equal(child.status, 0, label);
    assert.ok(child.stdout.startsWith(CLI_USAGE_START), label);
    assert.equal(child.stderr, '', label);
  }
});

test('caronte.cjs main: comando o flag non validi stampano l\'uso su stderr con uscita 1', t => {
  for (const args of [['boh'], ['boh', '--help'], ['constructor'], ['__proto__'], ['toString'], ['install-project', 'x'], ['install-project', '--dry-run', 'x']]) {
    const child = cli(t, args);
    const label = JSON.stringify(args);
    assert.equal(child.status, 1, label);
    assert.ok(child.stderr.startsWith(CLI_USAGE_START), label);
    assert.equal(child.stdout, '', label);
  }
});

// Copia minima del kit: tutti i moduli .cjs della radice e il routing richiesto con require relativo.
function copyKit(target) {
  fs.mkdirSync(target, { recursive: true });
  for (const name of fs.readdirSync(real)) if (name.endsWith('.cjs')) fs.copyFileSync(path.join(real, name), path.join(target, name));
  fs.cpSync(path.join(real, '.claude', 'routing'), path.join(target, '.claude', 'routing'), { recursive: true, dereference: true });
  // rtk-setup.cjs richiede questo hook.
  fs.mkdirSync(path.join(target, '.claude', 'hooks'), { recursive: true });
  fs.copyFileSync(path.join(real, '.claude', 'hooks', 'gateguard-rtk.cjs'), path.join(target, '.claude', 'hooks', 'gateguard-rtk.cjs'));
}

test('caronte.cjs main: una copia npm fuori da un clone Git è rifiutata, altrove no', t => {
  const base = temporary(t, 'caronte-npm-');
  const npmCopy = path.join(base, 'node_modules', 'caronte');
  const other = path.join(base, 'altro', 'caronte');
  copyKit(npmCopy);
  copyKit(other);
  const message = 'Caronte risolve una copia npm separata. Esegui npm link dal clone Git che aggiorni con git pull.';
  const rejected = cli(t, ['formal', 'doctor'], path.join(npmCopy, 'caronte.cjs'));
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.equal(rejected.stderr.trim(), message);
  const accepted = cli(t, ['formal', 'doctor'], path.join(other, 'caronte.cjs'));
  assert.ok(!accepted.stderr.includes(message), accepted.stderr);
});

// ---- kitAsset: ogni ramo ----
test('kitAsset: tabella dei rami di inclusione ed esclusione', () => {
  const { kitAsset, extraAssets } = require('../install.cjs');
  const ecc = require('../ecc-setup.cjs').location;
  const headroom = require('../headroom-setup.cjs').location;
  const [extra] = extraAssets;
  const table = [
    ['.claude/formal.local.json', false],
    ['.claude/FORMAL.local.json', false],
    ['.claude/settings.json', false],
    ['.claude/settings.local.json', false],
    [ecc, false],
    [ecc + '/x', false],
    [ecc + 'x', true],
    [headroom, false],
    [headroom + '/x', false],
    // headroom vive fuori da .claude/: il ramo del prefisso .claude/ lo esclude comunque.
    [headroom + 'x', false],
    ['.claude/skills/caronte-panel/.claude-plugin/types/a.d.ts', false],
    ['.claude/skills/caronte-panel/tsconfig.json', false],
    ['.claude/routing/formal/config.cjs', true],
    ['tools/ptc-local/ptc-local.cjs', true],
    ['tools/ptc-local/reports/a.json', false],
    ['tools/ptc-local/a.jsonl', false],
    ['tools/ptc-local/a.log', false],
    [extra, true],
    ['README.md', false],
  ];
  for (const [rel, expected] of table) assert.equal(kitAsset(rel), expected, rel);
});
