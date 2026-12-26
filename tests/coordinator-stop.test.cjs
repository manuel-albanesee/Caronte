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

test('fine turno: file di controllo, sotto-agent, stop_hook_active (solo con sotto-agent) e modifiche dei worker non bloccano', t => {
  const root = project(t);
  const env = { CLAUDE_PROJECT_DIR: root };
  stop.run(ev(root, 'UserPromptSubmit'), env);
  write(root, '.icm/run/run.json', '{}');
  write(root, '.claude/hooks/h.cjs', 'x');
  assert.equal(stop.run(ev(root, 'Stop'), env), null, 'file di controllo esenti');
  write(root, 'src/worker.js', 'scritto da un worker\n');
  assert.equal(stop.run(ev(root, 'Stop', { agent_id: 'w' }), env), null, 'evento di un sotto-agent ignorato');
  assert.equal(stop.run(ev(root, 'Stop', { agent_id: 'w', stop_hook_active: true }), env), null, 'sotto-agent anche con stop_hook_active');
  const active = stop.run(ev(root, 'Stop', { stop_hook_active: true }), env);
  assert.equal(active.decision, 'block', 'stop_hook_active non esenta il coordinatore');
  assert.match(active.reason, /src\/worker\.js/);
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

const lines = n => Array.from({ length: n }, (_, i) => 'riga ' + i).join('\n') + '\n';
function begin(t, balanced) {
  const root = project(t, balanced);
  const env = { CLAUDE_PROJECT_DIR: root };
  assert.equal(stop.run(ev(root, 'UserPromptSubmit'), env), null);
  return { root, env };
}
const stopOf = (root, env, extra = {}) => policyRules.stopCheck(policyRules.load(root, env), root, ev(root, 'Stop', extra), env);
const limits = (maxEditLines, maxEditFiles) => ({ maxEditLines, maxEditFiles, maxReads: 25 });

test('fine turno: stop_hook_active due volte di seguito blocca una volta sola e treeFile', t => {
  const { root, env } = begin(t);
  write(root, 'src/a.js', 'x\n');
  assert.equal(stop.run(ev(root, 'Stop', { stop_hook_active: true }), env).decision, 'block');
  assert.equal(stop.run(ev(root, 'Stop', { stop_hook_active: true }), env), null);
  assert.match(policyRules.treeFile(root, 'stop-1'), /-tree\.json$/);
  assert.equal(policyRules.treeFile(root, ''), null);
});

test('fine turno: conteggi esatti di righe, cancellazioni e file binari', t => {
  const { root, env } = begin(t, limits(100, 100));
  fs.rmSync(path.join(root, 'src/base.js'));
  write(root, 'src/tre.js', lines(3));
  write(root, 'src/bin.dat', Buffer.from([0, 1, 2, 0, 255]).toString('latin1'));
  const out = stop.run(ev(root, 'Stop'), env);
  assert.equal(out, null);
  const strict = begin(t, limits(100, 0));
  fs.rmSync(path.join(strict.root, 'src/base.js'));
  write(strict.root, 'src/tre.js', lines(3));
  assert.match(stopOf(strict.root, strict.env), /sono cambiati 2 file \(4 righe cambiate;/);
  // Modifica di un file esistente: una riga rimossa e una aggiunta.
  const mod = begin(t, limits(100, 0));
  write(mod.root, 'src/base.js', 'altra\n');
  assert.match(stopOf(mod.root, mod.env), /sono cambiati 1 file \(2 righe cambiate;/);
  // Binario modificato: numstat dà '-' e vale 0 righe.
  const bin = project(t, limits(100, 0));
  fs.writeFileSync(path.join(bin, 'src/b.bin'), Buffer.from([0, 1, 2, 3]));
  const binEnv = { CLAUDE_PROJECT_DIR: bin };
  stop.run(ev(bin, 'UserPromptSubmit'), binEnv);
  fs.writeFileSync(path.join(bin, 'src/b.bin'), Buffer.from([0, 9, 9, 9, 0]));
  assert.match(stopOf(bin, binEnv), /sono cambiati 1 file \(0 righe cambiate;/);
});

test('fine turno: soglie esatte su file e righe', t => {
  let c = begin(t, limits(5, 2));
  write(c.root, 'src/a.js', lines(3)); write(c.root, 'src/b.js', lines(2));
  assert.equal(stopOf(c.root, c.env), null, 'file e righe uguali al limite');
  c = begin(t, limits(5, 2));
  write(c.root, 'src/a.js', lines(3)); write(c.root, 'src/b.js', lines(3));
  assert.match(stopOf(c.root, c.env), /2 file \(6 righe/, 'righe oltre di uno');
  c = begin(t, limits(5, 2));
  write(c.root, 'src/a.js', 'a\n'); write(c.root, 'src/b.js', 'b\n'); write(c.root, 'src/c.js', 'c\n');
  assert.match(stopOf(c.root, c.env), /3 file \(3 righe/, 'file oltre di uno');
});

test('fine turno: elenco limitato a 8 file con «e altri N»', t => {
  for (const n of [8, 9]) {
    const c = begin(t, limits(1000, 0));
    for (let i = 0; i < n; i++) write(c.root, `src/f${i}.js`, 'x\n');
    const reason = stopOf(c.root, c.env);
    assert.match(reason, new RegExp(`sono cambiati ${n} file`));
    if (n === 8) assert.ok(!reason.includes('e altri'));
    else { assert.match(reason, /e altri 1\./); assert.ok(!reason.includes('src/f8.js')); }
  }
});

test('fine turno: in scrittura sono esenti solo i file di controllo, non .claude generico né .md', t => {
  const c = begin(t, limits(0, 0));
  write(c.root, '.claude/routing/x.cjs', 'x'); write(c.root, '.icm/r/run.json', '{}');
  assert.equal(stopOf(c.root, c.env), null);
  write(c.root, '.claude/agents/a.js', 'x\n');
  assert.match(stopOf(c.root, c.env), /\.claude\/agents\/a\.js/);
  const d = begin(t, limits(0, 0));
  write(d.root, 'docs/nota.md', 'x\n');
  assert.match(stopOf(d.root, d.env), /docs\/nota\.md/);
});

test('fine turno: pathKey distingue le maiuscole fuori da Windows', { skip: process.platform === 'win32' }, t => {
  const c = begin(t, limits(0, 0));
  write(c.root, '.caronte/.fsr/learning/reviews.sqlite3', 'x');
  assert.equal(stopOf(c.root, c.env), null, 'percorso di stato FSR escluso');
  write(c.root, '.caronte/.FSR/learning/reviews.sqlite3', 'x');
  assert.match(stopOf(c.root, c.env), /\.FSR\//);
});

test('fine turno: stati inutilizzabili e git fallito non bloccano, senza residui .tmp', t => {
  const { root, env } = begin(t, limits(0, 0));
  const file = policyRules.treeFile(root, 'stop-1');
  write(root, 'src/a.js', 'x\n');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const set = state => fs.writeFileSync(file, typeof state === 'string' ? state : JSON.stringify(state));
  set({ tree: null, blocked: false }); assert.equal(stopOf(root, env), null, 'tree nullo');
  set('{non json'); assert.equal(stopOf(root, env), null, 'JSON corrotto');
  set({ ...saved, blocked: true }); assert.equal(stopOf(root, env), null, 'già bloccato');
  set({ tree: '0'.repeat(40), blocked: false }); assert.equal(stopOf(root, env), null, 'diff fallito');
  set(saved);
  assert.match(stopOf(root, env), /src\/a\.js/, 'senza eccezioni chiamando direttamente stopCheck');
  assert.doesNotThrow(() => policyRules.markBaseline(root, ev(root, 'UserPromptSubmit'), env));
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter(n => n.endsWith('.tmp')), []);
});
