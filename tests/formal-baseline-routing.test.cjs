'use strict';
// Baseline dei difetti R1, R2a, R2b (delivery.cjs) e R3a, R3b (light-path.cjs).
// Ogni test esprime la proprieta CORRETTA e la dichiara violata con check(): finche il
// difetto esiste (stato aperto nel registro) il test passa; a difetto corretto va aggiornato il registro.
// Un solo processo, chiamate dirette ai moduli, nessuna attesa.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  check, knownDefect, SRC, gitRepo, put, interleaveRead, cleanEnv,
} = require('./helpers/formal-lab.cjs');

const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));
const lightPath = require(path.join(SRC, '.claude', 'routing', 'light-path.cjs'));
const icm = require(path.join(SRC, '.claude', 'routing', 'icm.cjs'));

// ------------------------------------------------------------------ fixture delivery
const PROFILE = 'implementazione-haiku';
const SESSION = 'sess';

const plan = (root, files) => delivery.plan(root, { profile: PROFILE, files, tests: [], noTestsReason: 'fixture' });
const auth = (root, p) => delivery.authorize(root, p.id, { session_id: SESSION, tool_input: { subagent_type: PROFILE } });
const ev = (root, agent, file = 'a.txt') => ({
  cwd: root, session_id: SESSION, agent_id: agent, agent_type: PROFILE,
  hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: file },
});
const activeFile = (root) => path.join(root, '.git', 'claude-routing-work', 'active.json');
const active = (root) => {
  try {
    return JSON.parse(fs.readFileSync(activeFile(root), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
};
// Vero per la lettura di .git/claude-routing-work/active.json, senza stringhe di separatore
const isActiveRead = (file) => {
  const p = path.resolve(file);
  return path.basename(p) === 'active.json' && path.basename(path.dirname(p)) === 'claude-routing-work';
};
// true se enforceWorker ammette l'evento, false se lo nega
function permitted(root, event) {
  try {
    delivery.enforceWorker(root, event);
    return true;
  } catch (e) {
    if (['FV_STALE', 'FV_RETIRED', 'FV_BUSY', 'FV_CONFLICT'].includes(e.code)) return false;
    if (/Nessun piano|assegnato a un altro|Chiudi la delega/.test(e.message)) return false;
    throw e;
  }
}

test('R1: due worker dello stesso profilo non ricevono entrambi il permesso', async (t) => {
  // Isola il comportamento storico dello stato: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  await knownDefect('R1', async () => {
    const root = gitRepo(t);
    const p = plan(root, ['a.txt']);
    auth(root, p);
    assert.equal(active(root).id, p.id, 'precondizione: delega attiva');
    assert.equal(active(root).agent, undefined, 'precondizione: nessun agente ancora registrato');

    let permitB;
    const { result: permitA } = interleaveRead(isActiveRead, () => {
      permitB = permitted(root, ev(root, 'B'));
    }, () => permitted(root, ev(root, 'A')));
    assert.equal(typeof permitB, 'boolean', 'precondizione: la chiamata annidata di B e avvenuta');

    const granted = [permitA && 'A', permitB && 'B'].filter(Boolean);
    check('R1', granted.length <= 1, 'permesso a piu worker: ' + granted.join(','));
    check('R1', active(root).agent === granted[0], 'agente registrato ' + active(root).agent + ', permesso a ' + granted[0]);
  });
});

test('R2a: evento tardivo del vecchio worker non si lega alla nuova delega', async (t) => {
  // Isola il comportamento storico dello stato: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  await knownDefect('R2a', async () => {
    const root = gitRepo(t);
    const p = plan(root, ['a.txt']);
    auth(root, p);
    assert.equal(permitted(root, ev(root, 'OLD')), true, 'precondizione: OLD ammesso sulla prima delega');
    assert.equal(active(root).agent, 'OLD', 'precondizione: OLD registrato');
    delivery.review(root, p.id);
    assert.equal(active(root), null, 'precondizione: review chiude la delega');
    const q = plan(root, ['a.txt']);
    auth(root, q);
    assert.equal(active(root).id, q.id, 'precondizione: nuova delega attiva');
    assert.equal(active(root).agent, undefined, 'precondizione: nuova delega senza agente');

    const oldAllowed = permitted(root, ev(root, 'OLD'));
    const newAllowed = permitted(root, ev(root, 'NEW'));
    check('R2a', !oldAllowed, 'il vecchio worker e ammesso sulla nuova delega');
    check('R2a', newAllowed, 'il worker legittimo e negato');
  });
});

test('R2b: il vecchio hook non risalva la delega chiusa sopra la nuova', async (t) => {
  // Isola il comportamento storico dello stato: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  await knownDefect('R2b', async () => {
    const root = gitRepo(t);
    const p = plan(root, ['a.txt']);
    auth(root, p);
    assert.equal(active(root).id, p.id, 'precondizione: delega A attiva');

    let q;
    interleaveRead(isActiveRead, () => {
      delivery.review(root, p.id);
      q = plan(root, ['a.txt']);
      auth(root, q);
    }, () => permitted(root, ev(root, 'OLD')));
    assert.ok(q, 'precondizione: nuova delega creata nella finestra');

    check('R2b', active(root).id === q.id, 'active.json punta a ' + active(root).id + ' (chiusa) invece di ' + q.id);
  });
});

// ------------------------------------------------------------------ fixture light-path
const SRC_FILES = ['src/a.js', 'src/b.js'];
const LP = {
  enabled: true, minReason: 20,
  thresholds: { balanced: { maxFiles: 4, maxCode: 2 }, strict: { maxFiles: 2, maxCode: 1 } },
  sensitivePrefixes: ['.claude/', '.icm/', '.github/', 'install.cjs', 'previous-files.json', 'package.json'],
  qualityExt: ['.js', '.cjs', '.mjs'], docExt: ['.md', '.txt', '.json', '.yml', '.yaml', '.toml'],
};
const POLICY = { lightPath: LP, largeTask: { keywords: ['migrazione', 'pipeline', 'fasi'], minPaths: 5, minLength: 1200 } };
const NODE_TEST = { runner: 'node', file: 'tests/a.test.cjs', because: 'copre il modulo' };

function lightRepo(t) {
  const files = {};
  for (const f of [...SRC_FILES, 'tests/a.test.cjs']) files[f] = 'base ' + f + '\n';
  const root = gitRepo(t, files);
  const tools = path.join(root, '..', path.basename(root) + '-tools');
  fs.mkdirSync(tools);
  t.after(() => fs.rmSync(tools, { recursive: true, force: true }));
  for (const tool of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(tools, tool), '');
  return { root, tools };
}
const stateDir = (r, id) => path.join(r.root, '.git', 'claude-routing-work', id);

// Debito aperto: file di codice modificati rispetto alla baseline del piano, review fallita
function openDebt(r) {
  const spec = delivery.plan(r.root, {
    profile: 'implementazione-sonnet', files: SRC_FILES, tests: [NODE_TEST], criteria: [{ id: 'c1', description: 'funziona' }],
  });
  const id = spec.id;
  for (const f of SRC_FILES) put(r.root, f, 'changed by ' + id + '\n');
  put(stateDir(r, id), 'light.json', { id, codeFiles: SRC_FILES });
  put(stateDir(r, id), 'review.json', { changed: SRC_FILES, diff: 'present', checks: 'fail' });
  return id;
}

// Fase ICM finta il cui verify contiene solo il testo del controllo, senza eseguirlo
function fakeRun(r, args) {
  const dir = '.icm/rim';
  put(r.root, dir + '/01_fix/CONTEXT.md', 'contratto\n');
  put(r.root, dir + '/run.json', {
    version: 1, runId: 'rim',
    stages: [{
      id: '01_fix', dependsOn: [], contract: dir + '/01_fix/CONTEXT.md', inputs: [], outputs: SRC_FILES,
      verify: { command: process.execPath, args },
    }],
  });
  return { run: dir + '/run.json', stage: '01_fix' };
}

// Trasferisce il debito x alla fase finta (gate con remedy)
function transfer(r, x, run) {
  const ctx = { write: true, objective: 'Correggi il bug in src/a.js', mode: 'balanced', run: run.run, stage: run.stage };
  const env = cleanEnv({ UB_TOOLS_DIR: r.tools });
  lightPath.gate(POLICY, r.root, { remedy: x }, null, ctx, env);
}

test('R3a: settle rifiuta un verify che contiene solo il testo del controllo', async (t) => {
  await knownDefect('R3a', async () => {
    const r = lightRepo(t);
    const x = openDebt(r);
    assert.notEqual(lightPath.debt(r.root), null, 'precondizione: debito aperto');
    const run = fakeRun(r, ['-e', '// quality-receipt.cjs check']);
    transfer(r, x, run);
    assert.ok(fs.existsSync(path.join(stateDir(r, x), 'transferred.json')), 'precondizione: debito trasferito');
    const loaded = icm.loadRun(r.root, run.run);
    assert.equal(icm.check(loaded, run.stage).status, 'pass', 'precondizione: la fase finta passa');
    assert.equal(icm.valid(loaded, run.stage).ok, true, 'precondizione: ricevuta ICM valida');

    let threw = false;
    try {
      lightPath.settle(r.root, x);
    } catch {
      threw = true;
    }
    const settled = fs.existsSync(path.join(stateDir(r, x), 'settled.json'));
    check('R3a', threw, 'settle accetta un verify senza il controllo reale');
    check('R3a', !settled, 'settled.json scritto per un verify finto');
  });
});

test('R3b: un settled.json non JSON non fa sparire il debito', async (t) => {
  await knownDefect('R3b', async () => {
    const r = lightRepo(t);
    const x = openDebt(r);
    const before = lightPath.debt(r.root);
    assert.notEqual(before, null, 'precondizione: debito aperto');
    assert.equal(before.id, x, 'precondizione: e il debito atteso');

    put(stateDir(r, x), 'settled.json', 'non json');
    let after = null;
    try {
      after = lightPath.debt(r.root);
    } catch {
      return; // errore esplicito: ammesso
    }
    check('R3b', after !== null, 'il debito sparisce con settled.json non JSON');
  });
});
