const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const A = require('../.claude/routing/autopilot.cjs');

const kit = path.resolve(__dirname, '..');
const T0 = Date.parse('2026-06-01T10:00:00.000Z');
const MIN = 60000;
const DAY = 24 * 60 * MIN;
const M = '.icm/demo/run.json';
const iso = (ms) => new Date(ms).toISOString();
const FORM_B = "const O='.icm/demo/',S='03_wrap';require('child_process').spawnSync('node',['.claude/routing/quality-receipt.cjs','check',O+S])";

function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function git(root, ...args) { assert.equal(spawnSync('git', args, { cwd: root }).status, 0, `git ${args.join(' ')}`); }

function stageDef(id, dependsOn, code) {
  const dir = `.icm/demo/${id}`;
  const outputs = code ? [`src/${id}.cjs`, `${dir}/output/quality.json`, `${dir}/output/review.json`] : [`docs/${id}.md`];
  return { id, contract: `${dir}/CONTEXT.md`, inputs: [], outputs, dependsOn, verify: { command: 'node', args: ['-e', 'process.exit(0)'] } };
}

function manifestData() {
  const doc = { ...stageDef('01_doc', [], false), profile: 'p1', class: 'c1' };
  const code = stageDef('02_code', ['01_doc'], true);
  code.verify.args = ['.claude/routing/quality-receipt.cjs', 'check', '.icm/demo/02_code', '--tests', 'tests/x.test.cjs'];
  const wrap = stageDef('03_wrap', ['02_code'], true);
  wrap.verify.args = ['-e', FORM_B];
  return { version: 1, runId: 'demo-1', objective: 'demo', stages: [doc, code, wrap] };
}

function repo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-autopilot2-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q');
  const data = manifestData();
  write(root, '.claude/routing/policy.json', fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  write(root, M, JSON.stringify(data, null, 2));
  for (const s of data.stages) {
    write(root, s.contract, `contratto ${s.id}`);
    for (const o of s.outputs) write(root, o, 'x');
  }
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'base');
  return root;
}

function exclude(root, line) {
  const file = path.join(root, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${line}\n`);
}

function trans(t, records) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-autopilot2-tr-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transcript.jsonl');
  fs.writeFileSync(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return file;
}

const human = (content) => ({ type: 'user', message: { role: 'user', content } });
const asst = (uuid, usage) => ({ type: 'assistant', ...(uuid ? { uuid } : {}), message: { role: 'assistant', content: [], ...(usage ? { usage } : {}) } });
const fpOf = (root) => A.fingerprint(root, M);
const promptOf = (root) => `autopilota approva ${M} ${fpOf(root).short}`;
const ev = (file) => ({ session_id: 's1', transcript_path: file });
const hint = (root) => `Per riprendere: autopilota approva ${M} ${fpOf(root).short}`;
const stateOf = (root) => A.readState(root, 's1');
const lockOf = (root) => `${A.statePath(root, 's1')}.lock`;
const stopOf = (t, root, records, now) => A.onStop(root, ev(trans(t, records)), now);
const real = (root) => fs.realpathSync.native(root).replace(/\\/g, '/');

// Stato v1 come lo scrivevano le versioni precedenti (senza version).
function seed(root, over = {}) {
  const st = {
    session: 's1', manifest: M, fingerprint: fpOf(root).fingerprint, status: 'on', reason: null, prompt: 'p', promptAt: iso(T0),
    pendingExpiresAt: iso(T0 + 10 * MIN), approvedAt: iso(T0), expiresAt: iso(T0 + DAY), continuations: 0, maxContinuations: 8,
    tokenBase: 0, maxTokens: 3000000, attempts: {}, lastNext: null, lastAt: null, stalls: 0, lastBlock: null, ...over,
  };
  A.writeState(root, 's1', st);
  return st;
}

function seed2(root, over = {}) {
  return seed(root, { version: 2, revision: 1, stopEpoch: 0, lastEventId: null, policyDigest: fpOf(root).policyDigest, worktree: real(root), ...over });
}

function approve(root) {
  const prompt = promptOf(root);
  const out = A.onPrompt(root, { session_id: 's1', prompt }, T0);
  return { prompt, out };
}

function cliStop(root) {
  const out = [];
  const err = [];
  const code = A.main(['stop', 's1'], { ...process.env, CLAUDE_PROJECT_DIR: root }, (s) => out.push(s), (s) => err.push(s));
  return { code, out, err };
}

// Orologio virtuale: Date.now e Atomics.wait misurano solo l'attesa voluta da acquire, non la lentezza dei processi Git (flaky su Windows).
function virtualClock(t, limit = 10000) {
  const realNow = Date.now;
  const realWait = Atomics.wait;
  const base = realNow();
  let ms = base;
  Date.now = () => ms;
  Atomics.wait = (_a, _i, _v, timeout) => {
    if (!(timeout >= 0 && timeout < Infinity)) throw new Error('attesa senza limite');
    ms += timeout;
    if (ms - base > limit) throw new Error(`orologio virtuale oltre ${limit} ms`);
    return 'timed-out';
  };
  const restore = () => { Date.now = realNow; Atomics.wait = realWait; };
  t.after(restore);
  return { restore, timed(fn) { const s = ms; const r = fn(); return { r, ms: ms - s }; } };
}

// Esegue run() e, alla k-esima lettura di file (fuori dal lock dello stato), dopo che la lettura è tornata, esegue action().
function interpose(root, k, action, run) {
  const orig = fs.readFileSync;
  const lock = lockOf(root);
  const info = { fired: false, continuationsAtFire: null };
  let n = 0;
  fs.readFileSync = function patched(...args) {
    const value = orig.apply(this, args);
    if (!info.fired && ++n >= k && !fs.existsSync(lock)) {
      info.fired = true;
      info.continuationsAtFire = JSON.parse(orig(A.statePath(root, 's1'), 'utf8')).continuations;
      action();
    }
    return value;
  };
  try { info.result = run(); } finally { fs.readFileSync = orig; }
  return info;
}

// ---------- T27: impronta, policy, worktree ----------

test('F10 T27: approvazione registrata con policy, worktree, revisione e senza evento', (t) => {
  const root = repo(t);
  const { prompt, out } = approve(root);
  assert.equal(out.message, 'Approvazione registrata: si attiva a fine turno dopo la verifica del transcript.\nverify wrapper (forma b): 03_wrap');
  const st = stateOf(root);
  assert.equal(st.version, 2);
  assert.equal(st.status, 'pending');
  assert.equal(st.prompt, prompt);
  assert.equal(st.policyDigest, fpOf(root).policyDigest);
  assert.match(st.policyDigest, /^[0-9a-f]{64}$/);
  assert.equal(st.worktree, real(root));
  assert.equal(st.revision, 1);
  assert.equal(st.stopEpoch, 0);
  assert.equal(st.lastEventId, null);
});

test('F10 T27: policy.json cambiata annulla la conferma e ferma chi è attivo', (t) => {
  const pending = repo(t);
  const { prompt } = approve(pending);
  write(pending, '.claude/routing/policy.json', `${fs.readFileSync(path.join(pending, '.claude/routing/policy.json'), 'utf8')}\n`);
  const out = stopOf(t, pending, [human(prompt), asst('u1')], T0 + 1000);
  assert.deepEqual(out, { systemMessage: 'Approvazione rifiutata: policy cambiata' });
  assert.equal(stateOf(pending).status, 'off');
  assert.equal(stateOf(pending).reason, 'policy cambiata');

  const active = repo(t);
  seed2(active);
  write(active, '.claude/routing/policy.json', `${fs.readFileSync(path.join(active, '.claude/routing/policy.json'), 'utf8')}\n`);
  assert.deepEqual(stopOf(t, active, [asst('u1')], T0 + 1000), { systemMessage: 'Autopilota fermato: policy cambiata.' });
  assert.equal(stateOf(active).status, 'off');
  assert.equal(stateOf(active).reason, 'policy cambiata');
});

test('F10 T27: configurazione formale locale cambiata ferma l\'autopilota', (t) => {
  const root = repo(t);
  exclude(root, '.claude/formal.local.json');
  seed2(root);
  const before = fpOf(root).policyDigest;
  write(root, '.claude/formal.local.json', '{"schemaVersion":1,"mode":"enforce"}');
  assert.notEqual(fpOf(root).policyDigest, before);
  assert.equal(fpOf(root).clean, true, 'il file locale è ignorato da Git');
  assert.deepEqual(stopOf(t, root, [asst('u1')], T0 + 1000), { systemMessage: 'Autopilota fermato: policy cambiata.' });
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).reason, 'policy cambiata');
});

test('F10 T27: file non tracciati elencati per nome, al massimo cinque; quelli ignorati e le ricevute non contano', (t) => {
  const root = repo(t);
  exclude(root, 'ignorato.txt');
  write(root, 'ignorato.txt', 'x');
  write(root, '.icm/demo/.state-demo-1/01_doc.json', JSON.stringify({ status: 'fail', reason: 'x', at: iso(T0) }));
  assert.equal(fpOf(root).clean, true);
  assert.deepEqual(fpOf(root).untracked, []);

  for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) write(root, `nuovo-${n}.txt`, 'x');
  const out = A.onPrompt(root, { session_id: 's1', prompt: promptOf(root) }, T0);
  assert.equal(out.message, 'Approvazione rifiutata: file non tracciati: nuovo-a.txt, nuovo-b.txt, nuovo-c.txt, nuovo-d.txt, nuovo-e.txt e altri 2');
  assert.equal(stateOf(root), null);

  const one = repo(t);
  write(one, 'solo.txt', 'x');
  assert.equal(A.onPrompt(one, { session_id: 's1', prompt: promptOf(one) }, T0).message, 'Approvazione rifiutata: file non tracciati: solo.txt');
});

test('F10 T27: transcript senza uuid annulla la conferma e mette in pausa chi è attivo', (t) => {
  const pending = repo(t);
  const { prompt } = approve(pending);
  assert.deepEqual(stopOf(t, pending, [human(prompt), asst()], T0 + 1000), { systemMessage: 'Approvazione rifiutata: transcript ambiguo' });
  assert.equal(stateOf(pending).status, 'off');
  assert.equal(stateOf(pending).reason, 'transcript ambiguo');

  const active = repo(t);
  seed2(active);
  assert.deepEqual(stopOf(t, active, [asst()], T0 + 1000), { systemMessage: `Autopilota in pausa: transcript ambiguo. ${hint(active)}` });
  const st = stateOf(active);
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'transcript ambiguo');
  assert.equal(st.continuations, 0);
});

test('F10 T27: stato copiato in un altro worktree non autorizza', (t) => {
  const a = repo(t);
  const b = repo(t);
  seed2(a);
  const target = A.statePath(b, 's1');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(A.statePath(a, 's1'), target);
  assert.equal(stateOf(b).fingerprint, stateOf(a).fingerprint);
  const out = stopOf(t, b, [asst('u1')], T0 + 1000);
  assert.deepEqual(out, { systemMessage: 'Autopilota fermato: policy cambiata.' });
  assert.equal(stateOf(b).status, 'off');
  assert.equal(stateOf(a).status, 'on');
});

test('F10 T27: stato di una versione futura non continua', (t) => {
  const root = repo(t);
  seed2(root, { version: 3 });
  const before = stateOf(root);
  assert.equal(stopOf(t, root, [asst('u1')], T0 + 1000), null);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0), null);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stato' }, T0).message, 'Autopilota: nessuno stato.');
  assert.deepEqual(stateOf(root), before);
  assert.equal(A.migrate(before), null);
});

// ---------- T28: concorrenza ----------

test('F10 T28: uno stop a ogni lettura di onStop non è mai sovrascritto', (t) => {
  const root = repo(t);
  const file = trans(t, [asst('u1')]);
  let fired = 0;
  for (let k = 1; k <= 60; k++) {
    seed2(root);
    const info = interpose(root, k, () => assert.equal(cliStop(root).code, 0), () => A.onStop(root, ev(file), T0 + 1000));
    if (!info.fired) break;
    fired++;
    const st = stateOf(root);
    assert.equal(st.status, 'off', `k=${k}`);
    assert.equal(st.reason, 'stop da CLI', `k=${k}`);
    assert.equal(st.stopEpoch, 1, `k=${k}`);
    if (info.continuationsAtFire === 0) assert.equal(info.result, null, `k=${k}: nessuna continuazione dopo lo stop`);
    else assert.equal(info.result.decision, 'block');
    assert.equal(fs.existsSync(lockOf(root)), false);
  }
  assert.ok(fired >= 3, `stop interposti: ${fired}`);
});

test('F10 T28: due Stop dello stesso evento danno una sola continuazione', (t) => {
  const root = repo(t);
  seed2(root);
  const file = trans(t, [asst('u1')]);
  const first = A.onStop(root, ev(file), T0 + 1000);
  assert.equal(first.decision, 'block');
  assert.match(first.reason, /\[ICM:\.icm\/demo\/run\.json\/01_doc\]/);
  assert.equal(A.onStop(root, ev(file), T0 + 2000), null);
  const st = stateOf(root);
  assert.equal(st.continuations, 1);
  assert.equal(st.status, 'on');
  assert.equal(typeof st.lastEventId, 'string');
  assert.equal(st.revision, 2);
});

test('F10 T28: uno stop dopo l\'approvazione resta anche se lo Stop arriva in ritardo', (t) => {
  const root = repo(t);
  const { prompt } = approve(root);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stop' }, T0 + 500).message, 'Autopilota fermato.');
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).stopEpoch, 1);
  assert.equal(stopOf(t, root, [human(prompt), asst('u1')], T0 + 1000), null);
  const st = stateOf(root);
  assert.equal(st.status, 'off');
  assert.equal(st.reason, 'stop dell\'utente');
  assert.equal(st.continuations, 0);
  // una nuova approvazione non azzera l'epoca di stop
  approve(root);
  assert.equal(stateOf(root).stopEpoch, 1);
  assert.equal(stateOf(root).status, 'pending');
});

test('F10 T28: prompt umano durante lo Stop vince sulla continuazione', (t) => {
  const root = repo(t);
  seed2(root);
  const file = trans(t, [asst('u1')]);
  const info = interpose(root, 2, () => {
    assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0 + 900).message, `Autopilota in pausa: prompt dell'utente. ${hint(root)}`);
  }, () => A.onStop(root, ev(file), T0 + 1000));
  assert.equal(info.fired, true);
  assert.equal(info.result, null);
  const st = stateOf(root);
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'prompt dell\'utente');
  assert.equal(st.continuations, 0);
});

// ---------- T29: limiti ----------

test('F10 T29: scadenza, limite di continuazioni e di token fermano senza continuazione', (t) => {
  const expired = repo(t);
  seed2(expired);
  assert.deepEqual(stopOf(t, expired, [asst('u1')], T0 + DAY + 1), { systemMessage: 'Autopilota scaduto: fermato.' });
  assert.equal(stateOf(expired).status, 'off');
  assert.equal(stateOf(expired).reason, 'scaduto');

  const capped = repo(t);
  seed2(capped, { maxContinuations: 2, continuations: 2 });
  assert.deepEqual(stopOf(t, capped, [asst('u1')], T0 + 1000), { systemMessage: `Autopilota in pausa: limite di continuazioni raggiunto. ${hint(capped)}` });
  assert.equal(stateOf(capped).status, 'paused');
  assert.equal(stateOf(capped).reason, 'limite continuazioni');
  assert.equal(stateOf(capped).continuations, 2);

  const heavy = repo(t);
  seed2(heavy, { maxTokens: 100 });
  const out = stopOf(t, heavy, [asst('u1', { input_tokens: 150, output_tokens: 10 })], T0 + 1000);
  assert.deepEqual(out, { systemMessage: `Autopilota in pausa: limite di token raggiunto. ${hint(heavy)}` });
  assert.equal(stateOf(heavy).status, 'paused');
  assert.equal(stateOf(heavy).reason, 'limite token');
  assert.equal(stateOf(heavy).continuations, 0);
});

// ---------- T32: transazioni ----------

test('F10 T32: commitIf con revisione o stopEpoch vecchi non scrive', (t) => {
  const root = repo(t);
  seed2(root);
  const seen = stateOf(root);
  const next = { ...seen, status: 'paused', reason: 'x' };
  assert.equal(A.commitIf(root, 's1', { ...seen, revision: 0 }, next), null);
  assert.equal(A.commitIf(root, 's1', { ...seen, stopEpoch: 5 }, next), null);
  assert.deepEqual(stateOf(root), seen);

  const saved = A.commitIf(root, 's1', seen, next);
  assert.equal(saved.revision, 2);
  assert.equal(stateOf(root).status, 'paused');

  A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stop' }, T0);
  const stopped = stateOf(root);
  assert.equal(stopped.status, 'off');
  assert.equal(stopped.stopEpoch, 1);
  assert.equal(A.commitIf(root, 's1', saved, { ...saved, status: 'on' }), null);
  assert.deepEqual(stateOf(root), stopped);
});

test('F10 T32: stato occupato: nessuna continuazione, comando rifiutato con messaggio, CLI esce 1', (t) => {
  const root = repo(t);
  seed2(root);
  const before = stateOf(root);
  // un lock di un altro host vale come vivo
  fs.writeFileSync(lockOf(root), JSON.stringify({ pid: 1, host: 'altro-host', startId: null, token: 'x' }));
  const file = trans(t, [asst('u1')]);
  const clock = virtualClock(t);
  let stop, prompt, c;
  try {
    stop = clock.timed(() => A.onStop(root, ev(file), T0 + 1000));
    prompt = clock.timed(() => A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0));
    c = clock.timed(() => cliStop(root));
  } finally {
    clock.restore();
  }
  const stopMs = stop.ms;
  const promptMs = prompt.ms;
  const cliMs = c.ms;
  const cli = c.r;
  assert.deepEqual(stop.r, { systemMessage: 'Autopilota: stato occupato, nessuna continuazione.' });
  assert.ok(stopMs < 900, 'Stop attende poco');
  assert.ok(stopMs >= 250, 'Stop non attende');
  assert.deepEqual(prompt.r, {
    message: 'Autopilota: stato occupato, comando non eseguito. Ripetilo; per fermare subito usa Esc.',
  });
  assert.ok(promptMs >= 1000, 'Comando non attende');
  assert.ok(cliMs >= 1000, 'CLI non attende');
  assert.ok(promptMs > stopMs, 'Comando attende meno di Stop');
  assert.equal(cli.code, 1);
  assert.deepEqual(cli.out, []);
  assert.equal(cli.err.length, 1);
  assert.match(cli.err[0], /^Autopilota NON fermato: /);
  assert.deepEqual(stateOf(root), before);
});

test('F10 T32: errore interno mette in pausa e non continua', (t) => {
  const root = repo(t);
  write(root, '.icm/demo/.state-demo-1/01_doc.json', JSON.stringify({ status: 'fail', reason: 'x', at: iso(T0) }));
  seed2(root, { attempts: null });
  const out = stopOf(t, root, [asst('u1')], T0 + 1000);
  assert.deepEqual(out, { systemMessage: 'Autopilota in pausa: errore interno.' });
  const st = stateOf(root);
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'errore interno');
  assert.equal(st.continuations, 0);
});

test('F10 T32: stato v1 pending annullato, on e waiting in pausa, serve nuova conferma', (t) => {
  const expected = {
    pending: { status: 'off', message: 'Approvazione v1 annullata: serve nuova conferma.' },
    on: { status: 'paused', message: 'Autopilota in pausa: stato v1, serve nuova conferma.' },
    waiting: { status: 'paused', message: 'Autopilota in pausa: stato v1, serve nuova conferma.' },
  };
  for (const [status, want] of Object.entries(expected)) {
    const root = repo(t);
    seed(root, { status });
    const out = stopOf(t, root, [asst('u1')], T0 + 1000);
    assert.deepEqual(out, { systemMessage: want.message }, status);
    const st = stateOf(root);
    assert.equal(st.version, 2, status);
    assert.equal(st.status, want.status, status);
    assert.equal(st.reason, 'stato v1, serve nuova conferma', status);
    assert.equal(st.continuations, 0, status);
    assert.equal(stopOf(t, root, [asst('u2')], T0 + 2000), null, status);
  }

  const prompted = repo(t);
  seed(prompted, { status: 'on' });
  assert.equal(A.onPrompt(prompted, { session_id: 's1', prompt: 'ciao' }, T0).message, 'Autopilota in pausa: stato v1, serve nuova conferma.');
  assert.equal(stateOf(prompted).status, 'paused');

  const done = repo(t);
  seed(done, { status: 'done' });
  assert.equal(stopOf(t, done, [asst('u1')], T0 + 1000), null);
  assert.match(A.onPrompt(done, { session_id: 's1', prompt: 'autopilota stato' }, T0).message, /^Autopilota done: /);
});

test('F10 T32: arresto durante la scrittura lascia lo stato precedente leggibile', (t) => {
  const root = repo(t);
  seed2(root);
  const before = stateOf(root);
  const file = A.statePath(root, 's1');
  const orig = fs.renameSync;
  fs.renameSync = function crashing(from, to, ...rest) {
    if (to === file) throw Object.assign(new Error('arresto simulato'), { code: 'EIO' });
    return orig.call(this, from, to, ...rest);
  };
  try {
    assert.throws(() => A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0), /arresto simulato/);
  } finally { fs.renameSync = orig; }
  assert.deepEqual(stateOf(root), before);
  assert.equal(fs.existsSync(lockOf(root)), false);
  // dopo l'arresto il sistema riparte dallo stato precedente
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0).message, `Autopilota in pausa: prompt dell'utente. ${hint(root)}`);
  assert.equal(stateOf(root).status, 'paused');
});

test('F10 T32: la migrazione da v1 azzera revisione e fermate e non tocca il resto', () => {
  const v1 = { status: 'off', reason: 'x', continuations: 3 };
  assert.deepEqual(A.migrate(v1), { ...v1, version: 2, revision: 0, stopEpoch: 0, lastEventId: null });
});

test('F10 T27: cinque file non tracciati sono elencati tutti, senza «e altri»', (t) => {
  const root = repo(t);
  for (const n of [1, 2, 3, 4, 5]) write(root, `nuovo${n}.txt`, 'x');
  const err = [];
  A.main(['fingerprint', M], { ...process.env, CLAUDE_PROJECT_DIR: root }, () => {}, (s) => err.push(s));
  assert.ok(err.includes('file non tracciati: nuovo1.txt, nuovo2.txt, nuovo3.txt, nuovo4.txt, nuovo5.txt'), err.join('\n'));
});

test('F10 T27: un uuid che non è testo, o vuoto, vale come transcript ambiguo', (t) => {
  for (const uuid of [7, '']) {
    const root = repo(t);
    seed2(root);
    const out = stopOf(t, root, [{ type: 'assistant', uuid, message: { role: 'assistant', content: [] } }], T0 + 1000);
    assert.notEqual(out?.decision, 'block', String(uuid));
    assert.equal(stateOf(root).status, 'paused', String(uuid));
  }
});

// ---------- T29: budget delle continuazioni ----------

const B = require('../.claude/routing/formal/budget.cjs');
const ledgerOf = (root) => JSON.parse(fs.readFileSync(path.join(B.ledgerDir(root), B.runKey('s1') + '.json'), 'utf8'));
const counted = (id, input, output) => ({ type: 'assistant', uuid: id, sessionId: 's1', message: { id, role: 'assistant', content: [], usage: { input_tokens: input, output_tokens: output } } });

// Il budget è testato come unità: il percorso host della policy è una fixture
// isolata, senza simulare la guardia di effetti o un'autorizzazione host.
function withPolicy(t, policy, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-autopilot2-pol-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, '.caronte', 'formal', 'policy.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(policy));
  t.mock.method(os, 'userInfo', () => ({ homedir: dir }));
  return fn();
}

test('F10 T29: la continuazione è prenotata prima di essere emessa e saldata allo Stop successivo', (t) => {
  const root = repo(t);
  seed2(root);
  const first = stopOf(t, root, [asst('u1')], T0 + 1000);
  assert.equal(first.decision, 'block');
  const request = A.readState(root, 's1').lastBlock.request;
  const id = B.idOf(B.runKey('s1'), request);
  const held = ledgerOf(root).records[id];
  assert.equal(held.kind, 'continuazione');
  assert.equal(held.phase, 'held');
  assert.equal(held.quota, 62500);
  assert.deepEqual(B.audit(ledgerOf(root)), []);

  const second = stopOf(t, root, [asst('u1'), counted('m1', 100, 60)], T0 + 2000);
  assert.equal(second.decision, 'block');
  const records = ledgerOf(root).records;
  assert.equal(records[id].phase, 'settled');
  assert.equal(records[id].used, 160);
  const next = A.readState(root, 's1').lastBlock.request;
  assert.notEqual(next, request);
  assert.equal(records[B.idOf(B.runKey('s1'), next)].phase, 'held');
  assert.deepEqual(B.audit(ledgerOf(root)), []);
});

test('F10 T29: quota esaurita in reserve: pausa, nessuna continuazione e nessuna prenotazione ripetuta', (t) => {
  withPolicy(t, { schemaVersion: 1, budgetMode: 'reserve', budgetLimitTokens: 10000, budgetSlots: 1 }, () => {
    const root = repo(t);
    seed2(root);
    const transcript = [];
    // lastNext azzerato tra gli Stop: il controllo di stallo non deve precedere il budget
    const unstall = () => A.writeState(root, 's1', { ...stateOf(root), lastNext: null });
    for (let i = 1; i <= 2; i += 1) {
      transcript.push(asst(`u${i}`));
      const out = stopOf(t, root, transcript, T0 + i * 1000);
      unstall();
      assert.equal(out.decision, 'block', `continuazione ${i}`);
    }
    assert.equal(ledgerOf(root).reserved, 10000);
    assert.equal(Object.keys(ledgerOf(root).records).length, 2);

    transcript.push(asst('u3'));
    const third = stopOf(t, root, transcript, T0 + 3000);
    assert.equal(third.decision, undefined);
    assert.equal(stateOf(root).status, 'paused');
    assert.equal(stateOf(root).reason, 'limite budget');
    assert.equal(Object.keys(ledgerOf(root).records).length, 2);

    transcript.push(asst('u4'));
    stopOf(t, root, transcript, T0 + 4000);
    assert.equal(Object.keys(ledgerOf(root).records).length, 2);
    assert.equal(ledgerOf(root).reserved, 10000);
  });
});

test('F10 T29: uno stop durante la continuazione annulla la prenotazione', (t) => {
  const root = repo(t);
  seed2(root);
  const dir = B.ledgerDir(root);
  const orig = fs.linkSync;
  let fired = 0;
  fs.linkSync = function patched(from, to, ...rest) {
    const value = orig.call(this, from, to, ...rest);
    if (!fired && String(to).startsWith(dir) && String(to).endsWith('.lock')) {
      fired += 1;
      A.main(['stop', 's1'], { ...process.env, CLAUDE_PROJECT_DIR: root }, () => {}, () => {});
    }
    return value;
  };
  let out;
  try { out = stopOf(t, root, [asst('u1')], T0 + 1000); } finally { fs.linkSync = orig; }
  assert.equal(fired, 1);
  assert.equal(out, null);
  assert.equal(stateOf(root).status, 'off');
  const ledger = ledgerOf(root);
  const recs = Object.values(ledger.records);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].phase, 'cancelled');
  assert.equal(ledger.reserved, 0);
});

test('F10 T29: righe ripetute dello stesso messaggio contate una volta', () => {
  const rec = (id, input, output) => ({ type: 'assistant', message: { ...(id ? { id } : {}), usage: { input_tokens: input, output_tokens: output } } });
  assert.equal(A.tokenUsage([rec('m1', 10, 5), rec('m1', 10, 40)]), 50);
  assert.equal(A.tokenUsage([rec('m1', 10, 5), rec('m1', 10, 40), rec(null, 7, 3), rec(null, 1, 1)]), 62);
});

test('F10 T29: errori I/O prima e dopo il CAS mantengono la quota incerta anche con un flag non attendibile', t => {
  for (const phase of ['prima', 'dopo']) {
    const root = repo(t); seed2(root);
    const target = A.statePath(root, 's1'), original = fs.renameSync;
    let fired = false;
    fs.renameSync = function (from, to, ...args) {
      if (!fired && to === target) {
        fired = true;
        if (phase === 'dopo') original.call(this, from, to, ...args);
        throw Object.assign(Error('I/O incerto'), { budgetNotStarted: true });
      }
      return original.call(this, from, to, ...args);
    };
    let out;
    try { out = stopOf(t, root, [asst('u1')], T0 + 1000); } finally { fs.renameSync = original; }
    assert.equal(fired, true, phase);
    assert.notEqual(out?.decision, 'block', phase);
    const ledger = ledgerOf(root), records = Object.values(ledger.records);
    assert.equal(records.length, 1, phase);
    assert.equal(records[0].phase, 'unknown', phase);
    assert.equal(ledger.reserved, records[0].quota, phase);
    assert.ok(ledger.reserved > 0, phase);
    assert.deepEqual(B.audit(ledger), [], phase);
  }
});

test('F10 T29: crash del processo prima o dopo il CAS conserva la prenotazione', { skip: process.platform === 'win32' }, t => {
  for (const phase of ['prima', 'dopo']) {
    const root = repo(t); seed2(root);
    const transcript = trans(t, [asst('u1')]);
    const script = `const fs=require('node:fs');
      const A=require(process.argv[1]), root=process.argv[2], target=A.statePath(root,'s1'), orig=fs.renameSync;
      fs.renameSync=function(from,to,...args){ if(to===target){ if(process.argv[4]==='dopo') orig.call(this,from,to,...args); process.kill(process.pid,'SIGKILL'); } return orig.call(this,from,to,...args); };
      A.onStop(root,{session_id:'s1',transcript_path:process.argv[3]},${T0 + 1000});`;
    const child = spawnSync(process.execPath, ['-e', script, require.resolve('../.claude/routing/autopilot.cjs'), root, transcript, phase], { encoding:'utf8' });
    assert.equal(child.signal, 'SIGKILL', phase + ': ' + child.stderr);
    const ledger = ledgerOf(root), records = Object.values(ledger.records);
    assert.equal(records.length, 1, phase);
    assert.equal(records[0].phase, 'held', phase);
    assert.equal(ledger.reserved, records[0].quota, phase);
    assert.ok(ledger.reserved > 0, phase);
    assert.deepEqual(B.audit(ledger), [], phase);
  }
});
