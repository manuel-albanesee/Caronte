'use strict';
// Equivalenza di enforceWorker e review: ogni riga della fixture, generata dal codice precedente alla divisione in funzioni,
// deve dare lo stesso esito, lo stesso messaggio e lo stesso stato su disco.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const golden = require('./fixtures/delivery-golden.json');
const { ROWS, evaluate, close } = require('./fixtures/delivery-golden-generate.cjs');

const kit = path.resolve(__dirname, '..');
const attese = new Map(golden.righe.map(({ id, ...riga }) => [id, riga]));
after(close);

// ---- Rami isolati e messaggi esatti di enforceWorker, in processo (il golden non li copre) ----
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
// Su Windows Git non apre os.devNull (\\.\nul): serve NUL.
const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : os.devNull;
const SESS = 's1';
const PROF = 'implementazione-haiku';
const RUNNER = 'node .claude/routing/delivery.cjs';

function withEnv(t, fn) {
  // Confronto di decisioni legacy: confine host simulato.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
  const saved = { ...process.env };
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dg-iso-')));
  try {
    const root = path.join(tmp, 'progetto');
    fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
    const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_CONFIG_NOSYSTEM: '1' };
    const init = spawnSync('git', ['init', '-q'], { cwd: root, env: gitEnv, encoding: 'utf8' });
    assert.equal(init.status, 0, init.stderr);
    for (const [name, text] of Object.entries({ 'a.txt': 'a\n', 'b.txt': 'b\n', 'a b.txt': 'ab\n', 't.test.cjs': '// test\n' })) fs.writeFileSync(path.join(root, name), text);
    for (const k of Object.keys(process.env)) if (k.startsWith('CARONTE_') || k.startsWith('CLAUDE_')) delete process.env[k];
    Object.assign(process.env, { CLAUDE_CONFIG_DIR: path.join(tmp, 'config'), CLAUDE_PROJECT_DIR: root, GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_CONFIG_NOSYSTEM: '1' });
    const delivery = require(path.join(kit, '.claude', 'routing', 'delivery.cjs'));
    const setStrict = on => {
      for (const k of ['CARONTE_ISOLATION', 'CARONTE_ISOLATION_BACKEND', 'CARONTE_ISOLATION_MODULE', 'CARONTE_ISOLATION_MODULE_SHA256']) delete process.env[k];
      if (!on) return;
      const { moduleDigest } = require(path.join(kit, '.claude', 'routing', 'isolation-guard.cjs'));
      Object.assign(process.env, {
        CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
        CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit),
      });
    };
    fn({ tmp, root, delivery, setStrict });
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
const planFile = (ctx, id) => path.join(ctx.root, '.git', 'claude-routing-work', id, 'plan.json');
const activeJson = ctx => path.join(ctx.root, '.git', 'claude-routing-work', 'active.json');
function openGrant(ctx, id, agent) {
  const dir = path.dirname(activeJson(ctx));
  for (const name of ['active.json', 'grant-registry.json', 'journal.jsonl']) fs.rmSync(path.join(dir, name), { force: true });
  const state = require('../.claude/routing/state.cjs');
  const grant = state.authorize(dir, { id, session: SESS, requestId: 'fixture', requestDigest: 'a'.repeat(64) }, () => {});
  if (agent) state.begin(dir, grant, agent);
}
// Piano normale in modalita base; con iso true lo riscrive con isolation (copia in tmp/cand) e attiva la modalita strict.
function makePlan(ctx, { iso, files = ['a.txt'], agent, cand = ['a.txt', 'b.txt'] }) {
  const id = ctx.delivery.plan(ctx.root, { profile: PROF, files: ['a.txt'], tests: [{ runner: 'node', file: 't.test.cjs', because: 'prova' }] }).id;
  const out = { id, candidateDir: path.join(ctx.tmp, 'cand') };
  if (iso) {
    for (const name of cand) {
      fs.mkdirSync(path.dirname(path.join(out.candidateDir, name)), { recursive: true });
      fs.writeFileSync(path.join(out.candidateDir, name), name + '\n');
    }
    const plan = JSON.parse(fs.readFileSync(planFile(ctx, id), 'utf8'));
    const exportDigest = require(path.join(kit, 'isolated-delivery.cjs')).digestTree(out.candidateDir);
    fs.writeFileSync(planFile(ctx, id), JSON.stringify({ ...plan, files, isolation: { baseCommit: '0'.repeat(40), candidateDir: out.candidateDir, exportDigest } }));
    ctx.setStrict(true);
  }
  openGrant(ctx, id, agent);
  return out;
}
function event(tool, input, cwd) {
  const e = { hook_event_name: 'PreToolUse', session_id: SESS, agent_id: 'w1', agent_type: PROF, tool_name: tool };
  if (input !== undefined) e.tool_input = input;
  if (cwd !== undefined) e.cwd = cwd;
  return e;
}
function outcome(ctx, e) {
  try { ctx.delivery.enforceWorker(ctx.root, e); return null; } catch (error) { return error.message; }
}
const boundAgent = ctx => JSON.parse(fs.readFileSync(activeJson(ctx), 'utf8')).agent;

test('isolato: cancellazione, tutti i rami di checkRemoveCommand', t => withEnv(t, ctx => {
  const { id } = makePlan(ctx, { iso: true, files: ['a.txt', 'b.txt', 'a b.txt'], cand: ['a.txt', 'b.txt', 'a b.txt'] });
  const rm = name => RUNNER + ' remove ' + id + ' ' + name;
  assert.equal(outcome(ctx, event('Bash', { command: rm('c.txt') }, ctx.root)), 'Cancellazione fuori dal perimetro del piano: c.txt');
  assert.equal(outcome(ctx, event('Bash', { command: rm('a b.txt') }, ctx.root)), 'Nome file con caratteri non ammessi nel comando remove: a b.txt');
  assert.equal(outcome(ctx, event('Bash', { command: rm('a.txt') }, path.join(ctx.root, 'sub'))), 'Esegui il comando dalla root del piano.');
  assert.equal(outcome(ctx, event('Bash', { command: rm('a.txt'), run_in_background: true }, ctx.root)), 'Il comando deve terminare prima della consegna.');
  assert.equal(outcome(ctx, event('Bash', { command: rm('a.txt'), run_in_background: false }, ctx.root)), null);
  assert.equal(boundAgent(ctx), 'w1');
  // cwd assente = radice del piano
  openGrant(ctx, id);
  assert.equal(outcome(ctx, event('Bash', { command: rm('b.txt') })), null);
}));

test('isolato: cwd assente nel comando remove con processo in altra cartella', t => withEnv(t, ctx => {
  const { id } = makePlan(ctx, { iso: true });
  const cwd = process.cwd();
  process.chdir(path.join(ctx.root, 'sub'));
  try {
    // senza event.cwd si usa la radice passata (root), non la cartella del processo
    assert.equal(outcome(ctx, event('Bash', { command: RUNNER + ' remove ' + id + ' a.txt' })), null);
  } finally { process.chdir(cwd); }
}));

test('isolato: Bash senza tool_input, mai TypeError', t => withEnv(t, ctx => {
  makePlan(ctx, { iso: true });
  const msg = 'Il worker può eseguire solo il comando di test mirato del brief. La suite completa spetta all’orchestratore.';
  assert.equal(outcome(ctx, event('Bash', undefined, ctx.root)), msg);
  assert.equal(outcome(ctx, event('Bash', undefined)), msg);
  assert.equal(outcome(ctx, event('PowerShell', undefined, ctx.root)), msg);
}));

test('isolato: comando di test mirato, rami cwd e background', t => withEnv(t, ctx => {
  const { id } = makePlan(ctx, { iso: true });
  const check = RUNNER + ' check ' + id;
  assert.equal(outcome(ctx, event('Bash', { command: check })), null);
  assert.equal(outcome(ctx, event('Bash', { command: check }, path.join(ctx.root, 'sub'))), 'Esegui il test dalla root del piano.');
  assert.equal(outcome(ctx, event('Bash', { command: check, run_in_background: true }, ctx.root)), 'Il test mirato deve terminare prima della consegna.');
  assert.equal(outcome(ctx, event('Bash', { command: 'npm test' }, ctx.root)), 'Il worker può eseguire solo il comando di test mirato del brief. La suite completa spetta all’orchestratore.');
}));

test('isolato: checkIsolatedEdit, percorso mancante e ?? tra file_path e notebook_path', t => withEnv(t, ctx => {
  const { candidateDir } = makePlan(ctx, { iso: true });
  assert.equal(outcome(ctx, event('Write', undefined, candidateDir)), 'Percorso di modifica mancante.');
  assert.equal(outcome(ctx, event('Write', {}, candidateDir)), 'Percorso di modifica mancante.');
  assert.equal(outcome(ctx, event('Write', { file_path: 5 }, candidateDir)), 'Percorso di modifica mancante.');
  // file_path vuoto non cade su notebook_path: la stringa vuota e' il percorso (la cwd, fuori dal perimetro)
  assert.equal(outcome(ctx, event('Write', { file_path: '', notebook_path: path.join(candidateDir, 'a.txt') }, ctx.root)),
    'Modalità isolata: si scrive solo nella copia candidata (' + candidateDir + '): ');
  assert.equal(outcome(ctx, event('NotebookEdit', { notebook_path: path.join(candidateDir, 'a.txt') }, ctx.root)), null);
  assert.equal(outcome(ctx, event('Write', { notebook_path: path.join(candidateDir, 'a.txt') }, ctx.root)), null);
}));

test('isolato: checkIsolatedEdit, messaggi con percorso e cwd assente', t => withEnv(t, ctx => {
  const { candidateDir } = makePlan(ctx, { iso: true, files: ['a.txt', 'b.txt', '.env', '.claude/settings.json', 'new.txt'], cand: ['a.txt', 'b.txt', '.env', '.claude/settings.json'] });
  const outside = path.join(ctx.root, 'a.txt');
  assert.equal(outcome(ctx, event('Edit', { file_path: outside }, ctx.root)), 'Modalità isolata: si scrive solo nella copia candidata (' + candidateDir + '): ' + outside);
  assert.equal(outcome(ctx, event('Edit', { file_path: path.join(candidateDir, 'c.txt') }, ctx.root)), 'File fuori dal perimetro scrivibile: c.txt');
  assert.equal(outcome(ctx, event('Edit', { file_path: candidateDir }, ctx.root)), 'File fuori dal perimetro scrivibile: ');
  assert.equal(outcome(ctx, event('Edit', { file_path: path.join(candidateDir, '.env') }, ctx.root)), 'Modalità isolata: percorso protetto o segreto: .env');
  assert.equal(outcome(ctx, event('Edit', { file_path: path.join(candidateDir, '.claude', 'settings.json') }, ctx.root)),
    'Modalità isolata: percorso protetto o segreto: .claude/settings.json');
  // cwd assente = radice del piano: il percorso relativo cade nell'albero reale, non nella copia
  assert.equal(outcome(ctx, event('Edit', { file_path: 'a.txt' })), 'Modalità isolata: si scrive solo nella copia candidata (' + candidateDir + '): a.txt');
  assert.equal(outcome(ctx, event('Edit', { file_path: 'a.txt' }, candidateDir)), null);
  assert.equal(outcome(ctx, event('Write', undefined)), 'Percorso di modifica mancante.');
  // file del piano non ancora esistente nella copia: ammesso, e lega il worker
  openGrant(ctx, JSON.parse(fs.readFileSync(activeJson(ctx), 'utf8')).id);
  assert.equal(boundAgent(ctx), undefined);
  assert.equal(outcome(ctx, event('Write', { file_path: path.join(candidateDir, 'new.txt') }, ctx.root)), null);
  assert.equal(boundAgent(ctx), 'w1');
}));

test('isolato: symlink nella copia verso un altro file del piano', t => withEnv(t, ctx => {
  const { candidateDir } = makePlan(ctx, { iso: true });
  try { fs.symlinkSync(path.join(candidateDir, 'a.txt'), path.join(candidateDir, 'link.txt')); } catch (e) {
    if (e.code === 'EPERM') return t.skip('symlink non consentito');
    throw e;
  }
  assert.equal(outcome(ctx, event('Write', { file_path: path.join(candidateDir, 'link.txt') }, ctx.root)), 'Modalità isolata: symlink non ammesso: a.txt');
}));

test('isolato: copia modificata prima del primo permesso, ammessa se il worker e gia legato', t => withEnv(t, ctx => {
  const { id, candidateDir } = makePlan(ctx, { iso: true });
  const target = path.join(candidateDir, 'a.txt');
  assert.equal(outcome(ctx, event('Write', { file_path: target }, ctx.root)), null);
  fs.writeFileSync(target, 'modificato\n');
  openGrant(ctx, id);
  assert.equal(outcome(ctx, event('Write', { file_path: target }, ctx.root)), 'La copia candidata è stata modificata prima della delega: ricrea il piano.');
  assert.equal(boundAgent(ctx), undefined);
  openGrant(ctx, id, 'w1');
  assert.equal(outcome(ctx, event('Write', { file_path: target }, ctx.root)), null);
  fs.rmSync(candidateDir, { recursive: true, force: true });
  assert.equal(outcome(ctx, event('Write', { file_path: target }, ctx.root)), 'Copia candidata mancante: ricrea il piano.');
}));

test('isolato: isolamento disattivato a meta consegna e modalita isolata con piano non isolato', t => withEnv(t, ctx => {
  const { id, candidateDir } = makePlan(ctx, { iso: true });
  ctx.setStrict(false);
  assert.equal(outcome(ctx, event('Write', { file_path: path.join(candidateDir, 'a.txt') }, ctx.root)), 'Isolamento disattivato a metà consegna: il piano è isolato, ricrealo.');
  assert.equal(outcome(ctx, event('Bash', { command: RUNNER + ' check ' + id }, ctx.root)), 'Isolamento disattivato a metà consegna: il piano è isolato, ricrealo.');
  makePlan(ctx, { iso: false });
  ctx.setStrict(true);
  assert.equal(outcome(ctx, event('Write', { file_path: 'a.txt' }, ctx.root)), 'Modalità isolata attiva ma il piano non è isolato: ricrea il piano.');
}));

test('diretto: cwd assente = radice del piano, tool_input assente', t => withEnv(t, ctx => {
  makePlan(ctx, { iso: false });
  assert.equal(outcome(ctx, event('Write', { file_path: 'a.txt' })), null);
  assert.equal(boundAgent(ctx), 'w1');
  assert.equal(outcome(ctx, event('Write', { file_path: 'b.txt' })), 'File fuori dal perimetro scrivibile: b.txt');
  assert.equal(outcome(ctx, event('Write', { file_path: 'a.txt' }, path.join(ctx.root, 'sub'))), 'File fuori dal perimetro scrivibile: a.txt');
  assert.equal(outcome(ctx, event('Write', undefined)), 'Percorso di modifica mancante.');
  assert.equal(outcome(ctx, event('Write', { file_path: '', notebook_path: 'a.txt' })), 'File fuori dal perimetro scrivibile: ');
  assert.equal(outcome(ctx, event('Bash', undefined)), 'Il worker può eseguire solo il comando di test mirato del brief. La suite completa spetta all’orchestratore.');
}));

test('la fixture copre esattamente la matrice, senza righe doppie', () => {
  assert.deepEqual([...attese.keys()].sort(), ROWS.map(row => row.id).sort());
  assert.equal(attese.size, golden.righe.length);
});

for (const tipo of ['enforce', 'review']) {
  test(`${tipo}: esito, messaggio e stato invariati`, t => {
    // La matrice confronta la semantica storica con l’autorità host simulata.
    const home = require('./helpers/protected-host.cjs').protectedHost(t);
    fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode: 'observe' }));
    const righe = ROWS.filter(row => row.tipo === tipo);
    assert.ok(righe.length > 0);
    for (const row of righe) assert.deepEqual(evaluate(kit, row), attese.get(row.id), row.id);
  });
}
