'use strict';
// Git muto: `git rev-parse` che si chiude con errore senza scrivere perché (visto sui runner Windows).
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OK = { status: 0, signal: null, stdout: 'fatto', stderr: '' };
const MUTE = { status: 1, signal: null, stdout: '', stderr: '' };
const READ = ['rev-parse', '--show-toplevel'];

function sequence(...results) {
  const run = () => results[Math.min(run.calls++, results.length - 1)];
  run.calls = 0;
  return run;
}

// Due copie della stessa regola: i moduli di isolamento stanno fuori dal progetto e non possono usare state.cjs.
for (const file of ['.claude/routing/state.cjs', 'isolated-delivery.cjs']) {
  const { gitRead } = require(path.join(ROOT, file));

  test(file + ': gitRead ripete una volta rev-parse muto', () => {
    const run = sequence(MUTE, OK);
    assert.equal(gitRead(run, READ), OK);
    assert.equal(run.calls, 2);
  });

  test(file + ': gitRead non ripete oltre una volta', () => {
    const run = sequence(MUTE);
    assert.equal(gitRead(run, READ), MUTE);
    assert.equal(run.calls, 2);
  });

  for (const [name, first, args] of [
    ['il comando può scrivere', MUTE, ['update-ref', 'refs/x', 'HEAD']],
    ['il processo non è partito', { ...MUTE, status: null, error: Error('ENOENT') }, READ],
    ['il processo è stato interrotto', { ...MUTE, status: null, signal: 'SIGTERM' }, READ],
    ['Git ha scritto il motivo', { ...MUTE, status: 128, stderr: 'fatal: x\n' }, READ],
    ['il comando è riuscito', OK, READ],
  ]) {
    test(file + ': gitRead non ripete se ' + name, () => {
      const run = sequence(first, OK);
      assert.equal(gitRead(run, args), first);
      assert.equal(run.calls, 1);
    });
  }
}

// Esegue uno script in un processo dove i primi `mute` avvii di `git rev-parse` escono muti; stampa il risultato JSON.
function withMuteGit(t, mute, body) {
  const repo = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'git-read-')));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true, maxRetries: 5 }));
  execFileSync('git', ['init', '-q'], { cwd: repo });
  const script = `
    const cp = require('node:child_process'); const real = cp.spawnSync; let left = ${mute}, reads = 0, room;
    cp.spawnSync = (command, args, options) => {
      if (!args.includes('rev-parse')) return real(command, args, options);
      reads++; room = options.maxBuffer;
      return left-- > 0 ? { status: 1, signal: null, stdout: options.encoding ? '' : Buffer.alloc(0), stderr: options.encoding ? '' : Buffer.alloc(0) } : real(command, args, options);
    };
    const load = file => require(require('node:path').join(${JSON.stringify(ROOT)}, file)); const repo = ${JSON.stringify(repo)};
    let value; try { value = (() => { ${body} })(); } catch (error) { value = { error: error.message }; }
    process.stdout.write(JSON.stringify({ value, reads, room }));`;
  const run = spawnSync(process.execPath, ['-e', script], { cwd: repo, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return { repo, ...JSON.parse(run.stdout) };
}

test('la cartella di stato si trova anche se Git resta muto una volta', t => {
  const { repo, value, reads } = withMuteGit(t, 1, "return load('.claude/routing/state.cjs').stateDir(repo);");
  assert.equal(path.normalize(value), path.join(repo, '.git', 'claude-routing-work'));
  assert.equal(reads, 2);
});

test('il registro budget si legge anche se Git resta muto una volta', t => {
  const { value, reads } = withMuteGit(t, 1, "return load('.claude/routing/formal/budget.cjs').read(repo, 'sessione');");
  assert.equal(value?.error, undefined);
  assert.equal(reads, 2);
});

test('la consegna riporta comando e stato quando Git resta muto due volte', t => {
  const { value, reads } = withMuteGit(t, 2, "return load('.claude/routing/delivery.cjs').check(repo, 'x');");
  assert.equal(value.error, 'git rev-parse non riuscito: stato 1, stderr vuoto');
  assert.equal(reads, 2);
});

test('la consegna prosegue se Git resta muto una volta sola', t => {
  const { value, room } = withMuteGit(t, 1, "return load('.claude/routing/delivery.cjs').check(repo, 'x');");
  assert.equal(value.error, 'REVIEW_ID non valido.');
  assert.equal(room, 24 * 1024 * 1024, 'un diff grande non deve essere tagliato');
});

test('la consegna riporta il motivo scritto da Git', t => {
  const { value } = withMuteGit(t, 0, "require('node:fs').rmSync(repo + '/.git', { recursive: true }); return load('.claude/routing/delivery.cjs').check(repo, 'x');");
  assert.match(value.error, /^fatal: /);
});
