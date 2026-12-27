'use strict';
// Supervisore dei test mirati (F08 T07): gruppo di processi proprio, scadenza con arresto dell'albero, prova della fine.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const supervise = require('../.claude/routing/supervise.cjs');
const { superviseRun, superviseSync, stopSync, stopTree, groupGone } = supervise;

const POSIX = process.platform !== 'win32';
const NODE = process.execPath;
const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const fresh = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sv-'))); dirs.push(d); return d; };
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
const until = async (cond, ms = 5000) => {
  const end = Date.now() + ms;
  while (!cond()) { if (Date.now() > end) throw Error('attesa scaduta'); await new Promise(r => setTimeout(r, 25)); }
};
const pidOf = file => (fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8')) || 0 : 0);
const killQuiet = (pid, signal = 'SIGKILL') => { try { process.kill(pid, signal); } catch { /* già terminato */ } };

// Figlio che avvia un nipote (scrive il suo pid in file) e resta fermo. ignoreTerm: entrambi ignorano SIGTERM.
const grandchildCode = ignoreTerm => (ignoreTerm ? "process.on('SIGTERM',()=>{});" : '') + 'setInterval(()=>{},1000)';
const childCode = (file, ignoreTerm) => `
const { spawn } = require('node:child_process');
const fs = require('node:fs');
${ignoreTerm ? "process.on('SIGTERM',()=>{});" : ''}
const g = spawn(process.execPath, ['-e', ${JSON.stringify(grandchildCode(ignoreTerm))}], { stdio: 'ignore' });
fs.writeFileSync(${JSON.stringify(file)}, String(g.pid));
setInterval(() => {}, 1000);`;
const cleanup = (t, file) => t.after(() => { killQuiet(pidOf(file)); });

test('superviseRun: uscita 0 e 3 con output nel log', async () => {
  const dir = fresh();
  const out0 = path.join(dir, 'ok.log'), out3 = path.join(dir, 'ko.log');
  const ok = await superviseRun(NODE, ['-e', "console.log('ciao uno'); console.error('ciao due')"], { outFile: out0, timeoutMs: 20000 });
  assert.deepEqual(ok, { code: 0, signal: null, timedOut: false, tree: 'terminato' });
  const log0 = fs.readFileSync(out0, 'utf8');
  assert.match(log0, /ciao uno/);
  assert.match(log0, /ciao due/);
  const ko = await superviseRun(NODE, ['-e', "console.log('fine'); process.exit(3)"], { outFile: out3, timeoutMs: 20000 });
  assert.deepEqual(ko, { code: 3, signal: null, timedOut: false, tree: 'terminato' });
  assert.match(fs.readFileSync(out3, 'utf8'), /fine/);
});

test('superviseRun: comando inesistente ENOENT, albero terminato', async () => {
  const dir = fresh();
  const result = await superviseRun(path.join(dir, 'non-esiste-xyz'), [], { outFile: path.join(dir, 'o.log'), timeoutMs: 20000 });
  assert.deepEqual(result, { code: null, error: 'ENOENT', timedOut: false, tree: 'terminato' });
});

test('superviseRun: scadenza con nipote vivo ferma tutto il gruppo', { skip: !POSIX }, async t => {
  const dir = fresh(), file = path.join(dir, 'nipote.pid');
  cleanup(t, file);
  const started = [];
  const run = superviseRun(NODE, ['-e', childCode(file, false)], { outFile: path.join(dir, 'o.log'), timeoutMs: 800, graceMs: 2500, onStart: pid => started.push(pid) });
  await until(() => pidOf(file) > 0);
  const grandchild = pidOf(file);
  assert.equal(alive(grandchild), true);
  const result = await run;
  assert.deepEqual(result, { code: null, error: 'ETIMEDOUT', timedOut: true, tree: 'cessato' });
  assert.equal(started.length, 1);
  assert.equal(groupGone(started[0]), true);
  await until(() => !alive(grandchild), 3000);
  assert.equal(alive(grandchild), false);
});

test('superviseRun: chi ignora SIGTERM riceve SIGKILL e il gruppo cessa', { skip: !POSIX }, async t => {
  const dir = fresh(), file = path.join(dir, 'nipote.pid');
  cleanup(t, file);
  const started = [];
  const begin = Date.now();
  const run = superviseRun(NODE, ['-e', childCode(file, true)], { outFile: path.join(dir, 'o.log'), timeoutMs: 600, graceMs: 3000, onStart: pid => started.push(pid) });
  await until(() => pidOf(file) > 0);
  const result = await run;
  assert.deepEqual(result, { code: null, error: 'ETIMEDOUT', timedOut: true, tree: 'cessato' });
  assert.ok(Date.now() - begin >= 600 + 3000 - 50, 'SIGTERM ignorato: la grazia è attesa prima di SIGKILL');
  assert.equal(groupGone(started[0]), true);
  await until(() => !alive(pidOf(file)), 3000);
});

test('superviseRun: onStart che lancia ferma il figlio e propaga l\'errore', { skip: !POSIX }, async () => {
  const dir = fresh();
  let started = 0;
  await assert.rejects(
    superviseRun(NODE, ['-e', 'setInterval(()=>{},1000)'], {
      outFile: path.join(dir, 'o.log'), timeoutMs: 20000, graceMs: 1000,
      onStart: pid => { started = pid; throw new Error('registrazione fallita'); },
    }),
    { message: 'registrazione fallita' });
  assert.ok(started > 0);
  assert.equal(groupGone(started), true);
});

test('stopTree: win32 con run finto usa taskkill con argomenti esatti e non prova', async () => {
  const calls = [];
  const run = (...call) => { calls.push(call); return { status: 0 }; };
  const saved = process.env.SystemRoot;
  process.env.SystemRoot = 'C:\\Finto';
  try {
    assert.equal(await stopTree(4321, { platform: 'win32', run }), 'non-provato');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], path.join('C:\\Finto', 'System32', 'taskkill.exe'));
    assert.deepEqual(calls[0][1], ['/PID', '4321', '/T', '/F']);
    assert.deepEqual(calls[0][2], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
    assert.equal(supervise.stopWindows(1, run), 'non-provato');
    delete process.env.SystemRoot;
    calls.length = 0;
    supervise.stopWindows(7, run);
    assert.equal(calls[0][0], path.join('C:\\Windows', 'System32', 'taskkill.exe'));
    assert.deepEqual(calls[0][1], ['/PID', '7', '/T', '/F']);
  } finally {
    if (saved === undefined) delete process.env.SystemRoot; else process.env.SystemRoot = saved;
  }
});

test('stopTree POSIX: gruppo già finito è cessato; gruppo vivo viene fermato', { skip: !POSIX }, async t => {
  const dead = spawn(NODE, ['-e', ''], { detached: true, stdio: 'ignore' });
  await new Promise(resolve => dead.once('exit', resolve));
  assert.equal(await stopTree(dead.pid, { platform: 'linux', graceMs: 300 }), 'cessato');
  const live = spawn(NODE, ['-e', 'setInterval(()=>{},1000)'], { detached: true, stdio: 'ignore' });
  t.after(() => killQuiet(-live.pid));
  const exited = new Promise(resolve => live.once('exit', resolve));
  assert.equal(groupGone(live.pid), false);
  assert.equal(await stopTree(live.pid, { platform: 'linux', graceMs: 1000 }), 'cessato');
  await exited;
});

test('groupGone: ESRCH vero, EPERM falso, gruppo vivo falso', { skip: !POSIX }, () => {
  const real = process.kill;
  try {
    process.kill = () => { throw Object.assign(new Error('perm'), { code: 'EPERM' }); };
    assert.equal(groupGone(999999), false);
    process.kill = () => { throw Object.assign(new Error('nessuno'), { code: 'ESRCH' }); };
    assert.equal(groupGone(999999), true);
    const seen = [];
    process.kill = (pid, sig) => { seen.push([pid, sig]); };
    assert.equal(groupGone(55), false);
    assert.deepEqual(seen, [[-55, 0]]);
  } finally { process.kill = real; }
});

// Il processo da fermare ha per padre un helper vivo che lo raccoglie: il test resta bloccato in stopSync e non può farlo lui.
function liveGroup(t) {
  const helper = spawn(NODE, ['-e', `
const { spawn } = require('node:child_process');
const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { detached: true, stdio: 'ignore' });
console.log(c.pid);
c.once('exit', () => process.exit(0));`], { stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => { helper.kill('SIGKILL'); });
  return new Promise(resolve => helper.stdout.once('data', data => resolve({ pid: Number(String(data).trim()), helper })));
}

test('stopSync: ferma un processo vero e su pid inesistente è cessato', { skip: !POSIX }, async t => {
  const { pid, helper } = await liveGroup(t);
  t.after(() => killQuiet(-pid));
  assert.equal(alive(pid), true);
  const exited = new Promise(resolve => helper.once('exit', resolve));
  assert.equal(stopSync(pid), 'cessato');
  await exited;
  assert.equal(alive(pid), false);
  assert.equal(stopSync(pid), 'cessato');
  assert.equal(stopSync(2 ** 22 + 12345), 'cessato');
});

const baseOptions = (dir, extra = {}) => ({ cwd: dir, env: process.env, log: path.join(dir, 'o.log'), timeout: 20000, ...extra });

test('superviseSync: uscita 0 e 3, output nel log e file di richiesta rimossi', () => {
  const dir = fresh();
  const ok = superviseSync(NODE, ['-e', "console.log('uno')"], baseOptions(dir));
  assert.deepEqual(ok, { status: 0, tree: 'terminato' });
  assert.match(fs.readFileSync(path.join(dir, 'o.log'), 'utf8'), /uno/);
  const ko = superviseSync(NODE, ['-e', "console.log('due'); process.exit(3)"], baseOptions(dir));
  assert.deepEqual(ko, { status: 3, tree: 'terminato' });
  assert.match(fs.readFileSync(path.join(dir, 'o.log'), 'utf8'), /due/);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['o.log']);
});

test('superviseSync: comando inesistente ENOENT', () => {
  const dir = fresh();
  const result = superviseSync(path.join(dir, 'non-esiste-xyz'), [], baseOptions(dir));
  assert.deepEqual(result, { status: null, error: { code: 'ENOENT' }, tree: 'terminato' });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['o.log'].filter(f => fs.existsSync(path.join(dir, f))));
});

test('superviseSync: scadenza con nipote vivo, ETIMEDOUT, albero cessato e nipote morto', { skip: !POSIX }, async t => {
  const dir = fresh(), file = path.join(dir, 'nipote.pid');
  cleanup(t, file);
  const result = superviseSync(NODE, ['-e', childCode(file, false)], baseOptions(dir, { timeout: 800 }));
  assert.deepEqual(result, { status: null, error: { code: 'ETIMEDOUT' }, tree: 'cessato' });
  const grandchild = pidOf(file);
  assert.ok(grandchild > 0);
  await until(() => !alive(grandchild), 3000);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['nipote.pid', 'o.log']);
});

test('superviseSync: supervisore che non parte dà ESUPERVISOR senza esito e senza file residui', () => {
  const dir = fresh();
  const bad = superviseSync(NODE, ['-e', ''], { cwd: dir, env: { ...process.env, NODE_OPTIONS: '--opzione-inesistente-xyz' }, log: path.join(dir, 'o.log'), timeout: 5000 });
  assert.deepEqual(bad, { status: null, error: { code: 'ESUPERVISOR' }, tree: 'non-provato' });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('supervise.cjs da riga di comando: richiesta illeggibile e azione sconosciuta falliscono', () => {
  const dir = fresh();
  const file = path.join(dir, 'richiesta.json');
  fs.writeFileSync(file, '{non json');
  const script = path.join(__dirname, '..', '.claude', 'routing', 'supervise.cjs');
  const run = require('node:child_process').spawnSync(NODE, [script, 'run', file], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.notEqual(run.stderr, '');
  assert.equal(fs.existsSync(file + '.esito'), false);
  const unknown = require('node:child_process').spawnSync(NODE, [script, 'altro'], { encoding: 'utf8' });
  assert.equal(unknown.status, 1);
  assert.equal(unknown.stderr.trim(), 'Uso interno: supervise.cjs run <richiesta.json> | stop <pid>');
});

test('superviseSync: supervisore ucciso a metà lascia ESUPERVISOR', { skip: !POSIX }, async t => {
  const dir = fresh(), file = path.join(dir, 'nipote.pid');
  cleanup(t, file);
  // Il test mirato termina il proprio supervisore (il padre) con SIGKILL: nessun esito scritto.
  const code = `
const fs = require('node:fs');
fs.writeFileSync(${JSON.stringify(file)}, String(process.pid));
process.kill(process.ppid, 'SIGKILL');
setInterval(() => {}, 1000);`;
  const result = superviseSync(NODE, ['-e', code], baseOptions(dir, { timeout: 5000 }));
  assert.deepEqual(result, { status: null, error: { code: 'ESUPERVISOR' }, tree: 'non-provato' });
  killQuiet(pidOf(file));
});

test('superviseSync track: il gruppo è registrato durante il test e tolto alla fine', () => {
  const calls = [];
  const dir = fresh();
  const stateModule = path.join(__dirname, '..', '.claude', 'routing', 'state.cjs');
  const stateDir = path.join(dir, 'stato');
  const cmd = `
const fs = require('node:fs');
const dir = ${JSON.stringify(stateDir)};
// La registrazione segue l'avvio: il processo la aspetta, al massimo 10 secondi.
const deadline = Date.now() + 10000;
const look = () => {
  let procs;
  try { ({ procs } = JSON.parse(fs.readFileSync(dir + '/active.json', 'utf8'))); } catch { /* riscrittura in corso */ }
  if (procs || Date.now() > deadline) fs.writeFileSync(${JSON.stringify(path.join(dir, 'durante.json'))}, JSON.stringify(procs || null));
  else setTimeout(look, 25);
};
look();`;
  const state = require(stateModule);
  const A = '11111111-1111-4111-8111-111111111111';
  state.authorize(stateDir, { id: A, session: 's1', requestId: 't1', requestDigest: 'a'.repeat(64) }, () => {});
  const result = superviseSync(NODE, ['-e', cmd], baseOptions(dir, { track: { dir: stateDir, id: A, runId: 'run-1' } }));
  assert.deepEqual(result, { status: 0, tree: 'terminato' });
  const during = JSON.parse(fs.readFileSync(path.join(dir, 'durante.json'), 'utf8'));
  assert.deepEqual(Object.keys(during), ['run-1']);
  assert.deepEqual(Object.keys(during['run-1']).sort(), ['at', 'host', 'pid', 'startId']);
  assert.ok(Number.isSafeInteger(during['run-1'].pid) && during['run-1'].pid > 0);
  const after = JSON.parse(fs.readFileSync(path.join(stateDir, 'active.json'), 'utf8'));
  assert.equal('procs' in after, false);
  assert.deepEqual(calls, []);
});
