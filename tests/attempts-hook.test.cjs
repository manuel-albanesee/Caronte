'use strict';
// Aggancio di attempts.guard all'hook validate-agent-brief: metadati PREMESSA e stop dopo due correzioni fallite.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { makeIndex } = require('./helpers/fsr-index.cjs');
const { inputMetadata, validate, hookOutput } = require('../.claude/hooks/validate-agent-brief.cjs');
const delivery = require('../.claude/routing/delivery.cjs');
const state = require('../.claude/routing/state.cjs');

const kit = path.resolve(__dirname, '..');
const saved = {};
const ENV = ['CARONTE_ECC_FULL', 'CARONTE_DELEGATION', 'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CONFIG_DIR', 'CARONTE_SKILL_INDEX',
  'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'];
for (const k of ENV) saved[k] = process.env[k];
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1',
});
const fsrDir = makeIndex();
const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'attempts-hook-cfg-'));
process.env.CARONTE_SKILL_INDEX = fsrDir;
process.env.CLAUDE_CONFIG_DIR = cfgDir;
test.after(() => {
  fs.rmSync(fsrDir, { recursive: true, force: true });
  fs.rmSync(cfgDir, { recursive: true, force: true });
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

const REASON = 'cambio strategia: ipotesi nuova sul parser';
const TEST_FILE = 'tests/t.test.cjs';
const uuid = () => crypto.randomUUID();

function temporary(t) {
  const p = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'attempts hook-')));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function repo(t) {
  const root = temporary(t);
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  git('init', '-q');
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true, dereference: true });
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  write(root, 'input.txt', 'a');
  write(root, 'contract-a.md', 'A');
  write(root, 'out-a.txt', 'A');
  write(root, 'src.js', 'module.exports = 0;\n');
  write(root, TEST_FILE, "require('node:test')('t', () => {});\n");
  write(root, '.icm/task/run.json', JSON.stringify({ version: 1, runId: 'test-w', stages: [
    { id: 'a', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['src.js', TEST_FILE], dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
  git('add', '.');
  git('commit', '-qm', 'base');
  return { root, state: path.join(git('rev-parse', '--absolute-git-dir').trim(), 'claude-routing-work') };
}
// Piano già revisionato su disco, con mtime di review.json fissato (secondi).
function history(r, { files, tests = [{ runner: 'node', file: TEST_FILE }], review, at }) {
  const id = uuid(), dir = path.join(r.state, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ id, files, tests }));
  fs.writeFileSync(path.join(dir, 'review.json'), JSON.stringify(review));
  fs.utimesSync(path.join(dir, 'review.json'), at, at);
  return id;
}
const failed = (r, at) => history(r, { files: ['src.js', TEST_FILE], at, review: {
  changed: ['src.js'], checks: 'fail', diff: 'present', testEvidence: [{ runner: 'node', file: TEST_FILE, outcome: 'fail', exitCode: 1 }] } });
const proof = (r, at, o = {}) => history(r, { files: [TEST_FILE], at, review: {
  changed: [TEST_FILE], checks: 'pass', diff: 'present', testEvidence: [{ runner: 'node', file: TEST_FILE, outcome: 'pass', exitCode: 0 }], ...o } });

function delegate(r, meta = '', profile = 'ecc-tdd-guide') {
  const planned = delivery.plan(r.root, { profile, files: ['src.js', TEST_FILE], tests: [{ runner: 'node', file: TEST_FILE, because: 'regressione' }] });
  const prompt = ['OBIETTIVO: correggi src.js', 'INPUT: nessuno', 'ICM_RUN: .icm/task/run.json', 'ICM_STAGE: a', 'ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []', 'RIUSO: nessuno: nessuna funzione nuova', meta,
    'FATTI: due correzioni precedenti hanno fallito', 'VINCOLI: modifica src.js', 'ROUTING: regressione', 'CAPABILITY: write', 'REVIEW_ID: ' + planned.id,
    'USCITA: esito', 'VERIFICA: test mirato'].filter(Boolean).join('\n');
  return { id: planned.id, event: { tool_name: 'Agent', session_id: 's1', tool_input: { subagent_type: profile, prompt } } };
}
const active = (r) => fs.existsSync(path.join(r.state, 'active.json'));

// ---------------------------------------------------------------- inputMetadata
test('inputMetadata riconosce PREMESSA e ne rifiuta il duplicato', () => {
  assert.deepEqual(inputMetadata('nota\nPREMESSA: falsa abc ragione'), { PREMESSA: 'falsa abc ragione' });
  assert.throws(() => inputMetadata('PREMESSA: a\nPREMESSA: b'), { message: 'Metadato duplicato: PREMESSA' });
});
test('inputMetadata: chiavi nei blocchi di codice ignorate, recinzioni ``` e ~~~', () => {
  assert.deepEqual(inputMetadata('```\nICM_RUN: a\n```\nICM_RUN: b'), { ICM_RUN: 'b' });
  assert.deepEqual(inputMetadata('~~~\nICM_RUN: a\n~~~\nICM_STAGE: s'), { ICM_STAGE: 's' });
  assert.deepEqual(inputMetadata('   ```js\nICM_RUN: a\n```'), {});
  assert.deepEqual(inputMetadata('   ```js\nICM_RUN: a\n```\nICM_STAGE: s'), { ICM_STAGE: 's' });
  assert.deepEqual(inputMetadata('```\nICM_RUN: a\n```\n```\nICM_RUN: b\n```'), {});
  // una recinzione di ~ non chiude una di `, una più corta o con testo dopo non chiude
  assert.deepEqual(inputMetadata('````\nICM_RUN: a\n~~~~\nICM_RUN: b\n```\nICM_RUN: c\n```` x\nICM_RUN: d\n````\nICM_STAGE: e'), { ICM_STAGE: 'e' });
  assert.deepEqual(inputMetadata('```\nICM_RUN: a\n`````\nICM_STAGE: s'), { ICM_STAGE: 's' });
  // quattro spazi non sono una recinzione
  assert.deepEqual(inputMetadata('    ```\nICM_RUN: a'), { ICM_RUN: 'a' });
  // blocco non chiuso: tutto ignorato
  assert.deepEqual(inputMetadata('```\nICM_RUN: a'), {});
});
test('inputMetadata: duplicato, valore vuoto, spazi e chiavi personalizzate', () => {
  assert.throws(() => inputMetadata('ICM_RUN: a\nICM_RUN: b'), /duplicato: ICM_RUN/);
  assert.throws(() => inputMetadata('ICM_RUN: a\n```\nICM_RUN: x\n```\nICM_RUN: b'));
  assert.deepEqual(inputMetadata('PREMESSA:   '), { PREMESSA: '' });
  assert.deepEqual(inputMetadata('ICM_RUN:\t  x y  '), { ICM_RUN: 'x y' });
  assert.deepEqual(inputMetadata('  ICM_RUN: a\nXICM_RUN: b\nICM_RUN a'), {});
  assert.deepEqual(inputMetadata('CAPABILITY: write\nICM_RUN: a\nROUTING: x', ['CAPABILITY', 'ROUTING']), { CAPABILITY: 'write', ROUTING: 'x' });
  assert.throws(() => inputMetadata('ROUTING: a\nROUTING: b', ['ROUTING']), /ROUTING/);
  assert.deepEqual(inputMetadata(''), {});
});

// ---------------------------------------------------------------- validate
test('validate ignora tool diversi da Agent e Task e accetta Task', () => {
  const r = repo(temporary_t());
  assert.equal(validate({ tool_name: 'Bash', tool_input: { command: 'ls' } }, r.root), undefined);
  assert.equal(validate({ tool_name: 'Read', tool_input: {} }, r.root), undefined);
  assert.throws(() => validate({ tool_name: 'Task', tool_input: { subagent_type: 'ricerca-haiku', prompt: 'TODO' } }, r.root));
  const ro = { tool_name: 'Task', tool_input: { subagent_type: 'ricerca-haiku', prompt: 'OBIETTIVO: trova il chiamante\nINPUT: nessuno\nECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nFATTI: errore riproducibile\nVINCOLI: sola lettura\nROUTING: ricerca\nUSCITA: percorso e riga\nVERIFICA: identifica il chiamante' } };
  assert.equal(validate(ro, r.root), undefined);
});
function temporary_t() { const cleanups = []; const t = { after: (f) => cleanups.push(f) }; test.after(() => cleanups.forEach((f) => f())); return t; }

test('delega di sola lettura ammessa senza guardia, anche con catena fallita', (t) => {
  const r = repo(t);
  failed(r, 1000); failed(r, 2000);
  const e = { tool_name: 'Agent', tool_input: { subagent_type: 'ricerca-haiku', prompt: 'OBIETTIVO: trova il chiamante\nINPUT: nessuno\nECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nFATTI: errore riproducibile\nVINCOLI: sola lettura\nROUTING: ricerca\nUSCITA: percorso e riga\nVERIFICA: identifica il chiamante' } };
  validate(e, r.root);
  assert.equal(active(r), false);
});
test('delega di scrittura con una sola correzione fallita passa e apre active.json', (t) => {
  // Fixture della policy storica: guardia host simulata solo in questo test.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
  const r = repo(t);
  failed(r, 1000);
  const d = delegate(r);
  validate(d.event, r.root);
  assert.equal(active(r), true);
});
test('due correzioni fallite: delega negata con Blocco e senza active.json', (t) => {
  // Fixture della policy storica: guardia host simulata solo in questo test.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
  const r = repo(t);
  const a = failed(r, 1000), b = failed(r, 2000);
  const d = delegate(r);
  assert.throws(() => validate(d.event, r.root), (e) => {
    assert.match(e.message, new RegExp('^Stop correzioni: il test ' + TEST_FILE.replace('.', '\\.') + ' \\(node\\) è fallito in 2 correzioni consecutive \\(' + a + ', ' + b + '\\) senza un pass in mezzo\\.'));
    assert.match(e.message, /ESCALATION non sblocca questo stop\.$/);
    return true;
  });
  assert.equal(active(r), false);
  // ESCALATION non sblocca
  const withEscalation = { ...d.event, tool_input: { ...d.event.tool_input, prompt: d.event.tool_input.prompt.replace('ROUTING: regressione', 'ROUTING: regressione\nESCALATION: tentativo fallito, nuova evidenza') } };
  assert.throws(() => validate(withEscalation, r.root), /Stop correzioni/);
  assert.equal(active(r), false);
});
test('PREMESSA valida con prova di soli test sblocca la delega e crea active.json', (t) => {
  // Fixture della policy storica: guardia host simulata solo in questo test.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
  const r = repo(t);
  failed(r, 1000); failed(r, 2000);
  const p = proof(r, 3000);
  const d = delegate(r, 'PREMESSA: falsa ' + p + ' ' + REASON);
  validate(d.event, r.root);
  assert.equal(active(r), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.state, 'active.json'), 'utf8')).id, d.id);
});
test('PREMESSA non valida, incerta o con prova inadatta resta negata', (t) => {
  // Fixture della policy storica: guardia host simulata solo in questo test.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
  const r = repo(t);
  failed(r, 1000); failed(r, 2000);
  const p = proof(r, 3000);
  const old = proof(r, 1500);
  const cases = [
    ['PREMESSA: boh', /^PREMESSA non valida: usa PREMESSA: confermata\|falsa\|incerta/],
    ['PREMESSA: falsa ' + p + ' troppo corto', /^PREMESSA non valida/],
    ['PREMESSA: incerta ' + p + ' ' + REASON, /^PREMESSA incerta: lo stop resta\./],
    ['PREMESSA: falsa ' + uuid() + ' ' + REASON, /^Prova .+ non valida: piano o revisione assenti o illeggibili\.$/],
    ['PREMESSA: falsa ' + old + ' ' + REASON, /non valida: precede l'ultima correzione fallita/],
  ];
  for (const [meta, re] of cases) {
    const d = delegate(r, meta);
    assert.throws(() => validate(d.event, r.root), { message: re }, meta);
    assert.equal(active(r), false);
  }
});
test('coesistenza ECC completo: la delega nativa salta il brief Caronte', (t) => {
  const r = repo(t);
  const native = { tool_name: 'Agent', agent_id: 'n', agent_type: 'ecc:x', session_id: 's', tool_input: { subagent_type: 'ecc:y', prompt: 'TODO' } };
  assert.throws(() => validate(native, r.root));
  process.env.CARONTE_ECC_FULL = '1';
  try { assert.equal(validate(native, r.root), undefined); } finally { delete process.env.CARONTE_ECC_FULL; }
  assert.throws(() => validate(native, r.root));
});

test('lint: stessa chiave di lint in due piani revisionati nega la delega di scrittura', (t) => {
  // Fixture della policy storica: guardia host simulata solo in questo test.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
  const r = repo(t);
  const K = 'lint:src.js:no-unused-vars';
  for (const at of [1000, 2000]) {
    const id = history(r, { files: ['src.js', TEST_FILE], at, review: {
      changed: ['src.js'], checks: 'fail', diff: 'present', testEvidence: [] } });
    const out = path.join(r.state, id, 'quality', 'output');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'lint-failed.json'), JSON.stringify({ version: 1, keys: [K], logSha256: 'a'.repeat(64) }));
  }
  const d = delegate(r);
  assert.throws(() => validate(d.event, r.root), (e) => {
    assert.match(e.message, /problema di lint/);
    assert.ok(e.message.includes(K));
    return true;
  });
  assert.equal(active(r), false);
});
// ---------------------------------------------------------------- hookOutput
test('hookOutput: nessuna uscita per altri strumenti, diniego con motivo per JSON rotto e brief non valido', (t) => {
  const r = repo(t);
  assert.equal(hookOutput('\uFEFF' + JSON.stringify({ tool_name: 'Bash', cwd: r.root, tool_input: { command: 'ls' } }), {}), null);
  const rotto = hookOutput('{', { CLAUDE_PROJECT_DIR: r.root }).hookSpecificOutput;
  assert.deepEqual([rotto.hookEventName, rotto.permissionDecision], ['PreToolUse', 'deny']);
  const event = { tool_name: 'Agent', session_id: 's1', cwd: path.join(r.root, 'assente'), tool_input: { subagent_type: 'ricerca-haiku', prompt: 'TODO' } };
  const negato = hookOutput(JSON.stringify(event), { CLAUDE_PROJECT_DIR: r.root }).hookSpecificOutput;
  assert.equal(negato.permissionDecision, 'deny');
  assert.match(negato.permissionDecisionReason, /Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA\. Conserva i letterali/);
});
test('hookOutput: l\'avviso di budget della seconda delega arriva come messaggio, la prima resta silenziosa', (t) => {
  // Fixture della policy storica: guardia host simulata solo in questo test.
  const protectedHome = require('./helpers/protected-host.cjs').protectedHost(t);
  const r = repo(t), policy = path.join(temporary(t), 'policy.json'), saved = process.env.CARONTE_FORMAL_POLICY;
  t.after(() => { if (saved === undefined) delete process.env.CARONTE_FORMAL_POLICY; else process.env.CARONTE_FORMAL_POLICY = saved; });
  fs.writeFileSync(path.join(protectedHome, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe', budgetMode: 'report', budgetLimitTokens: 10000, budgetSlots: 1 }));
  fs.writeFileSync(policy, JSON.stringify({ schemaVersion: 1, budgetMode: 'report', budgetLimitTokens: 10000, budgetSlots: 1 }));
  process.env.CARONTE_FORMAL_POLICY = policy;
  const run = (n) => { const d = delegate(r); return { id: d.id, out: hookOutput(JSON.stringify({ ...d.event, tool_use_id: 'u' + n, cwd: r.root }), {}) }; };
  const first = run(1);
  assert.equal(first.out, null);
  state.release(r.state, first.id);
  const second = run(2);
  assert.deepEqual(Object.keys(second.out), ['systemMessage']);
  assert.match(second.out.systemMessage, /^Budget \(report\)[^\n]*$/);
});
