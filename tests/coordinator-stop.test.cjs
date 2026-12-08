const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const stop = require('../.claude/hooks/coordinator-stop.cjs');
const policyRules = require('../.claude/routing/policy.cjs');

const kit = path.resolve(__dirname, '..');
function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function project(t, balanced) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte stop-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const policy = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  if (balanced) policy.coordinator.balanced = balanced;
  write(root, '.claude/routing/policy.json', JSON.stringify(policy));
  write(root, 'src/base.js', 'una riga\n');
  return root;
}
const ev = (root, hook_event_name, extra = {}) => ({ hook_event_name, session_id: 'stop-1', cwd: root, ...extra });

test('fine turno: una scrittura da shell fuori dalla delega riapre il turno una sola volta', t => {
  const root = project(t);
  const env = { CLAUDE_PROJECT_DIR: root };
  assert.equal(stop.run(ev(root, 'UserPromptSubmit'), env), null);
  assert.equal(stop.run(ev(root, 'Stop'), env), null, 'nessuna modifica: nessun blocco');
  write(root, 'src/nuovo.js', 'modificato da sed o node\n');
  const out = stop.run(ev(root, 'Stop'), env);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /src\/nuovo\.js/);
  assert.match(out.reason, /deleg/);
  assert.equal(stop.run(ev(root, 'Stop'), env), null, 'il blocco non si ripete nello stesso turno');
});

test('fine turno: file di controllo, sotto-agent, stop_hook_active e modifiche dei worker non bloccano', t => {
  const root = project(t);
  const env = { CLAUDE_PROJECT_DIR: root };
  stop.run(ev(root, 'UserPromptSubmit'), env);
  write(root, '.icm/run/run.json', '{}');
  write(root, '.claude/hooks/h.cjs', 'x');
  assert.equal(stop.run(ev(root, 'Stop'), env), null, 'file di controllo esenti');
  write(root, 'src/worker.js', 'scritto da un worker\n');
  assert.equal(stop.run(ev(root, 'Stop', { agent_id: 'w' }), env), null, 'evento di un sotto-agent ignorato');
  assert.equal(stop.run(ev(root, 'Stop', { stop_hook_active: true }), env), null);
  // Dopo la delega la baseline si aggiorna: le modifiche del worker non sono del coordinatore.
  stop.run(ev(root, 'PostToolUse', { tool_name: 'Agent' }), env);
  assert.equal(stop.run(ev(root, 'Stop'), env), null);
  write(root, 'src/dopo.js', 'ancora il coordinatore\n');
  assert.match(stop.run(ev(root, 'Stop'), env).reason, /src\/dopo\.js/);
});

test('fine turno: soglie di policy, finestra nativeFlow dell\'utente e fail open', t => {
  const root = project(t, { maxEditLines: 60, maxEditFiles: 3, maxReads: 25 });
  const env = { CLAUDE_PROJECT_DIR: root };
  stop.run(ev(root, 'UserPromptSubmit'), env);
  write(root, 'src/piccolo.js', 'una riga\n');
  assert.equal(stop.run(ev(root, 'Stop'), env), null, 'entro 60 righe e 3 file');
  write(root, 'src/grande.js', Array.from({ length: 80 }, (_, i) => 'riga ' + i).join('\n') + '\n');
  assert.match(stop.run(ev(root, 'Stop'), env).reason, /src\/grande\.js/);
  // Procedura ECC nativa digitata dall'utente: nessun blocco in balanced.
  const native = project(t);
  const nativeEnv = { CLAUDE_PROJECT_DIR: native };
  policyRules.newTurn(policyRules.load(native, nativeEnv), native, ev(native, 'UserPromptSubmit', { prompt: '/ecc:tdd aggiungi il caso' }));
  stop.run(ev(native, 'UserPromptSubmit'), nativeEnv);
  write(native, 'src/tdd.js', 'x\n');
  assert.equal(stop.run(ev(native, 'Stop'), nativeEnv), null);
  // Senza repository Git o senza baseline il controllo non blocca.
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte plain-'));
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }));
  assert.equal(stop.run(ev(plain, 'Stop'), { CLAUDE_PROJECT_DIR: plain }), null);
});

test('fine turno: le scritture SQLite di FSR non entrano nella baseline né nascondono modifiche al progetto', t => {
  for (const home of ['.caronte/.fsr', 'runtime FSR [local]']) {
    const root = project(t);
    const env = {
      ...process.env,
      CLAUDE_PROJECT_DIR: root,
      FSR_HOME: home.startsWith('.') ? '' : path.join(root, home),
    };
    const db = home + '/learning/reviews.sqlite3';
    assert.equal(stop.run(ev(root, 'UserPromptSubmit'), env), null);
    for (const suffix of ['', '-journal', '-wal', '-shm']) write(root, db + suffix, 'stato sintetico');
    assert.equal(stop.run(ev(root, 'Stop'), env), null);

    // L'istantanea Git non deve conservare neppure i byte del database non ancora ignorato.
    const options = { cwd: root, encoding: 'utf8' };
    const blob = spawnSync('git', ['hash-object', '--', db], options);
    assert.equal(blob.status, 0, blob.stderr);
    assert.notEqual(spawnSync('git', ['cat-file', '-e', blob.stdout.trim()], options).status, 0);

    const unrelated = 'src/reviews.sqlite3';
    write(root, unrelated, 'file del progetto');
    const report = stop.run(ev(root, 'Stop'), env);
    assert.equal(report.decision, 'block');
    assert.match(report.reason, /src\/reviews\.sqlite3/);
    assert.ok(!report.reason.includes(db));
  }
});
