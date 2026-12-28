const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { canonicalRoot, planRepository, applyRepositories, ignoreCheckouts, cloneArgs, gitEnv } = require('../repository-setup.cjs');
const { repositorySpec } = require('../headroom-setup.cjs');
const { headroomPaths, ensureCaronteDir } = require('../.claude/routing/caronte-home.cjs');

const cleanups = [];
test.after(() => { for (const dir of cleanups) fs.rmSync(dir, { recursive: true, force: true }); });

function run(cwd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, env, encoding: 'utf8' });
  assert.equal(result.status, 0, 'git ' + args.join(' ') + ': ' + result.stderr);
  return result.stdout.trim();
}

function temp() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'repo-setup-')));
  cleanups.push(dir);
  return dir;
}

function sameFile(actual, expected) {
  assert.ok(actual, 'percorso exclude assente: ' + actual);
  assert.equal(fs.realpathSync.native(actual), fs.realpathSync.native(expected));
}

function makeRemote(extra = {}) {
  const remote = temp();
  run(remote, ['init', '-q']);
  fs.writeFileSync(path.join(remote, 'pyproject.toml'), 'name = "headroom-ai"\n');
  for (const [name, content] of Object.entries(extra)) {
    fs.mkdirSync(path.dirname(path.join(remote, name)), { recursive: true });
    fs.writeFileSync(path.join(remote, name), content);
  }
  run(remote, ['add', '-A']);
  run(remote, ['commit', '-q', '-m', 'init']);
  run(remote, ['tag', 'v1']);
  return { remote, sha: run(remote, ['rev-parse', 'v1^{commit}']) };
}

function makeSpec(remote, sha, shared = repositorySpec.shared) {
  const spec = {
    name: 'Headroom', location: 'sub/headroom', repository: remote, release: 'v1', revision: sha,
    validate: folder => /^name\s*=\s*"headroom-ai"\s*$/m.test(fs.readFileSync(path.join(folder, 'pyproject.toml'), 'utf8')),
  };
  if (shared) spec.shared = shared;
  return spec;
}

function makeRoot() {
  const root = temp();
  fs.mkdirSync(path.join(root, '.claude-routing-backups'));
  return root;
}

test('C1: checkout pianificato prima delle cartelle del kit si unisce senza ENOTEMPTY', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const spec = makeSpec(remote, sha);
  const plan = planRepository(root, spec);
  const folder = path.join(root, 'sub/headroom');
  fs.mkdirSync(path.join(folder, 'workspace'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'config'));
  fs.writeFileSync(path.join(folder, 'workspace', 'dati.txt'), 'utente');
  applyRepositories(root, [plan], () => {});
  assert.equal(plan.report.status, 'installed');
  assert.ok(fs.existsSync(path.join(folder, '.git')));
  assert.ok(fs.existsSync(path.join(folder, 'pyproject.toml')));
  assert.equal(fs.readFileSync(path.join(folder, 'workspace', 'dati.txt'), 'utf8'), 'utente');
  assert.ok(fs.existsSync(path.join(folder, 'config')));
  assert.deepEqual(fs.readdirSync(path.join(root, '.claude-routing-backups')), []);
});

test('C1 con ensureCaronteDir reale', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const spec = { ...makeSpec(remote, sha), location: require('../.claude/routing/caronte-home.cjs').relative.headroom };
  const plan = planRepository(root, spec);
  ensureCaronteDir(root);
  applyRepositories(root, [plan], () => {});
  const paths = headroomPaths(root);
  assert.ok(fs.existsSync(path.join(paths.base, '.git')));
  assert.ok(fs.existsSync(paths.workspace) && fs.existsSync(paths.config));
});

test('C2: cartella con sole workspace e config senza .git e riparabile', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const folder = path.join(root, 'sub/headroom');
  fs.mkdirSync(path.join(folder, 'workspace'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'config'));
  const plan = planRepository(root, makeSpec(remote, sha));
  assert.equal(plan.report.status, 'planned');
  assert.equal(plan.report.path, 'sub/headroom');
  assert.equal(plan.report.revision, sha);
  assert.equal(plan.folder, folder);
  assert.equal(plan.exclude, null);
  applyRepositories(root, [plan], () => {});
  assert.equal(plan.report.status, 'installed');
  assert.ok(fs.existsSync(path.join(folder, '.git')));
  const again = planRepository(root, makeSpec(remote, sha));
  assert.equal(again.report.status, 'present');
  assert.equal(again.report.revision, sha);
});

test('C3: errore dopo lo spostamento, rollback solo delle voci del checkout', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const folder = path.join(root, 'sub/headroom');
  fs.mkdirSync(path.join(folder, 'workspace'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'config'));
  fs.writeFileSync(path.join(folder, 'workspace', 'dati.txt'), 'utente');
  const plan = planRepository(root, makeSpec(remote, sha));
  assert.ok(plan.exclude);
  assert.throws(() => applyRepositories(root, [plan], () => { throw Error('scrittura fallita'); }), /scrittura fallita/);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['config', 'workspace']);
  assert.equal(fs.readFileSync(path.join(folder, 'workspace', 'dati.txt'), 'utf8'), 'utente');
  assert.equal(plan.report.status, 'planned');
  assert.deepEqual(fs.readdirSync(path.join(root, '.claude-routing-backups')), []);
});

test('C3b: cartella creata dal checkout viene rimossa al rollback', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const plan = planRepository(root, makeSpec(remote, sha));
  assert.throws(() => applyRepositories(root, [plan], () => { throw Error('scrittura fallita'); }), /scrittura fallita/);
  assert.equal(fs.existsSync(path.join(root, 'sub/headroom')), false);
});

test('C4: voce del checkout gia presente, errore prima di ogni spostamento', () => {
  const { remote, sha } = makeRemote({ 'workspace/x.txt': 'x' });
  const root = makeRoot();
  const folder = path.join(root, 'sub/headroom');
  fs.mkdirSync(path.join(folder, 'workspace'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'config'));
  fs.writeFileSync(path.join(folder, 'workspace', 'dati.txt'), 'utente');
  const plan = planRepository(root, makeSpec(remote, sha));
  assert.throws(() => applyRepositories(root, [plan], () => {}), /workspace/);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['config', 'workspace']);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'workspace')), ['dati.txt']);
  assert.equal(plan.report.status, 'planned');
});

test('C5: cartella con voci estranee o spec senza shared non e riconosciuta', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const folder = path.join(root, 'sub/headroom');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'altro.txt'), 'x');
  assert.throws(() => planRepository(root, makeSpec(remote, sha)), /Checkout Headroom non riconosciuto: /);
  fs.rmSync(folder, { recursive: true });
  fs.mkdirSync(path.join(folder, 'workspace'), { recursive: true });
  assert.throws(() => planRepository(root, makeSpec(remote, sha, null)), /Checkout Headroom non riconosciuto: /);
  fs.writeFileSync(path.join(folder, 'workspace', 'f'), 'x');
  fs.mkdirSync(path.join(folder, '.git'));
  assert.throws(() => planRepository(root, makeSpec(remote, sha)), /non riconosciuto/);
});

test('planRepository: percorso occupato da un file e checkout presente', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  fs.writeFileSync(path.join(root, 'sub'), 'x');
  assert.throws(() => planRepository(root, { ...makeSpec(remote, sha), location: 'sub' }), /Percorso Headroom occupato: sub/);
});

test('planRepository e applyRepositories: esclusione Git scritta una volta, cartella nuova', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const plan = planRepository(root, makeSpec(remote, sha));
  sameFile(plan.exclude, path.join(root, '.git', 'info', 'exclude'));
  const writes = [];
  applyRepositories(root, [plan], (file, text) => { writes.push([file, text]); fs.writeFileSync(file, text); });
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], plan.exclude);
  assert.match(writes[0][1], /^\/sub\/headroom\/$/m);
  assert.equal(plan.report.status, 'installed');
  const again = planRepository(root, makeSpec(remote, sha));
  assert.equal(again.exclude, null);
  assert.equal(again.report.status, 'present');
});

test('planRepository: root raggiunta da un link ha l\'esclusione del repository', () => {
  const { remote, sha } = makeRemote();
  const real = makeRoot();
  run(real, ['init', '-q']);
  const link = path.join(temp(), 'link');
  fs.symlinkSync(real, link, 'junction');
  sameFile(planRepository(link, makeSpec(remote, sha)).exclude, path.join(real, '.git', 'info', 'exclude'));
});

test('planRepository: root fuori da un repository Git non ha esclusione', () => {
  const { remote, sha } = makeRemote();
  assert.equal(planRepository(makeRoot(), makeSpec(remote, sha)).exclude, null);
});

test('applyRepositories: revisione inattesa e download fallito', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const bad = planRepository(root, makeSpec(remote, 'a'.repeat(40)));
  assert.throws(() => applyRepositories(root, [bad], () => {}), /Revisione inattesa per la release Headroom\./);
  const missing = planRepository(root, { ...makeSpec(remote, sha), repository: path.join(root, 'assente') });
  assert.throws(() => applyRepositories(root, [missing], () => {}), /Download Headroom non riuscito: /);
  assert.deepEqual(fs.readdirSync(path.join(root, '.claude-routing-backups')), []);
});

test('C6: repositorySpec.shared coincide con le cartelle di headroomPaths', () => {
  const root = '/progetto';
  const paths = headroomPaths(root);
  assert.deepEqual(repositorySpec.shared, [path.basename(paths.workspace), path.basename(paths.config)]);
});

test('gitEnv: rimuove GIT_* in ogni maiuscolo e disabilita il prompt', () => {
  assert.deepEqual(gitEnv({ GIT_DIR: 'x', git_work_tree: 'y', Git_Foo: 'z', PATH: 'p', GIT_TERMINAL_PROMPT: '1', XGIT_A: 'k' }),
    { PATH: 'p', XGIT_A: 'k', GIT_TERMINAL_PROMPT: '0' });
});

test('GIT_DIR dell\'ambiente non influenza planRepository', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const previous = process.env.GIT_DIR;
  process.env.GIT_DIR = path.join(root, 'inesistente');
  try { sameFile(planRepository(root, makeSpec(remote, sha)).exclude, path.join(root, '.git', 'info', 'exclude')); }
  finally { if (previous === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = previous; }
});

test('cloneArgs: modalita live, quiet e opzioni Windows', () => {
  const spec = { release: 'v9', repository: 'repo-url' };
  const base = ['-c', 'advice.detachedHead=false', 'clone'];
  const tail = ['--depth=1', '--branch', 'v9', '--', 'repo-url', 'dest'];
  assert.deepEqual(cloneArgs(spec, 'dest', false, 'linux'), [...base, '--quiet', ...tail]);
  assert.deepEqual(cloneArgs(spec, 'dest', undefined, 'linux'), [...base, '--quiet', ...tail]);
  assert.deepEqual(cloneArgs(spec, 'dest', true, 'linux'), [...base, '--progress', ...tail]);
  assert.deepEqual(cloneArgs(spec, 'dest', false, 'win32'), [...base, '--quiet', '-c', 'core.longpaths=true', ...tail]);
});

function checkoutSpec(remote, sha, origin, validate = () => true) {
  const folder = temp();
  run(folder, ['init', '-q']);
  fs.writeFileSync(path.join(folder, 'pyproject.toml'), 'name = "headroom-ai"\n');
  run(folder, ['add', '-A']);
  run(folder, ['commit', '-q', '-m', 'x']);
  if (origin) run(folder, ['remote', 'add', 'origin', origin]);
  const root = makeRoot();
  fs.mkdirSync(path.join(root, 'sub'));
  fs.cpSync(folder, path.join(root, 'sub/headroom'), { recursive: true, dereference: true });
  return { root, spec: { ...makeSpec(remote, sha), repository: 'https://github.com/Org/Repo.git', validate } };
}

test('inspect: riconosce il checkout con URL equivalente e valida ogni condizione', () => {
  const { remote, sha } = makeRemote();
  for (const origin of ['git@github.com:org/repo', 'https://github.com/ORG/repo.git', 'https://github.com/org/repo']) {
    const { root, spec } = checkoutSpec(remote, sha, origin);
    const plan = planRepository(root, spec);
    assert.equal(plan.report.status, 'present');
    assert.equal(plan.report.revision, run(path.join(root, 'sub/headroom'), ['rev-parse', 'HEAD']));
    assert.match(plan.report.revision, /^[a-f0-9]{40}$/);
  }
  const rejects = [
    checkoutSpec(remote, sha, null),
    checkoutSpec(remote, sha, 'https://github.com/org/altro'),
    checkoutSpec(remote, sha, 'https://github.com/org/repo', () => false),
  ];
  for (const { root, spec } of rejects) assert.throws(() => planRepository(root, spec), /^Error: Checkout Headroom non riconosciuto: .*sub.headroom$/);
  const noHead = makeRoot();
  fs.mkdirSync(path.join(noHead, 'sub/headroom'), { recursive: true });
  run(path.join(noHead, 'sub/headroom'), ['init', '-q']);
  run(path.join(noHead, 'sub/headroom'), ['remote', 'add', 'origin', remote]);
  fs.writeFileSync(path.join(noHead, 'sub/headroom/pyproject.toml'), 'name = "headroom-ai"\n');
  assert.throws(() => planRepository(noHead, makeSpec(remote, sha)), /non riconosciuto/);
  const fileGit = makeRoot();
  fs.mkdirSync(path.join(fileGit, 'sub/headroom'), { recursive: true });
  fs.writeFileSync(path.join(fileGit, 'sub/headroom/.git'), 'gitdir: x');
  fs.writeFileSync(path.join(fileGit, 'sub/headroom/pyproject.toml'), 'name = "headroom-ai"\n');
  assert.throws(() => planRepository(fileGit, makeSpec(remote, sha)), /non riconosciuto/);
});

test('mergeable: cartella vuota, mista o con shared parziale', () => {
  const { remote, sha } = makeRemote();
  const empty = makeRoot();
  fs.mkdirSync(path.join(empty, 'sub/headroom'), { recursive: true });
  assert.equal(planRepository(empty, makeSpec(remote, sha)).report.status, 'planned');
  assert.equal(planRepository(empty, makeSpec(remote, sha, null)).report.status, 'planned');
  const mixed = makeRoot();
  fs.mkdirSync(path.join(mixed, 'sub/headroom/workspace'), { recursive: true });
  fs.writeFileSync(path.join(mixed, 'sub/headroom/altro'), 'x');
  assert.throws(() => planRepository(mixed, makeSpec(remote, sha)), /non riconosciuto/);
  const partial = makeRoot();
  fs.mkdirSync(path.join(partial, 'sub/headroom/config'), { recursive: true });
  assert.equal(planRepository(partial, makeSpec(remote, sha)).report.status, 'planned');
  const dotGit = makeRoot();
  fs.mkdirSync(path.join(dotGit, 'sub/headroom/.git'), { recursive: true });
  assert.throws(() => planRepository(dotGit, makeSpec(remote, sha)), /non riconosciuto/);
});

test('progress: chiamate esatte per Headroom ed ECC, ramo live', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const eccSpec = { ...makeSpec(remote, sha), name: 'ECC', location: 'ecc' };
  const plans = [planRepository(root, makeSpec(remote, sha)), planRepository(root, eccSpec)];
  const calls = [];
  const progress = (...args) => calls.push(args);
  progress.interactive = true;
  const stderr = process.stderr.write;
  process.stderr.write = () => true;
  try { applyRepositories(root, plans, () => {}, progress); } finally { process.stderr.write = stderr; }
  assert.deepEqual(calls, [
    ['Headroom: scarico il repository v1 da GitHub.', 4, 'Headroom', 0],
    ['Headroom: download verificato.', undefined, 'Headroom', 25],
    ['ECC: scarico il repository v1 da GitHub.', 3, 'ECC', 0],
    ['ECC: download verificato.', undefined, 'ECC', 75],
    ['ECC: repository installato nel progetto.', undefined, 'ECC', 100],
  ]);
  assert.deepEqual(plans.map(plan => plan.report.status), ['installed', 'installed']);
});

test('download: errore di avvio di git riportato nel messaggio', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const plan = planRepository(root, makeSpec(remote, sha));
  const previous = process.env.PATH;
  process.env.PATH = '';
  try { assert.throws(() => applyRepositories(root, [plan], () => {}), /^Error: Download Headroom non riuscito: .*ENOENT/); }
  finally { process.env.PATH = previous; }
});

test('download: stderr di git nel messaggio', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const plan = planRepository(root, { ...makeSpec(remote, sha), release: 'assente' });
  assert.throws(() => applyRepositories(root, [plan], () => {}), /^Error: Download Headroom non riuscito: .*assente/s);
});

test('collisione su secondo checkout: nessuno spostamento, messaggio esatto', () => {
  const first = makeRemote();
  const second = makeRemote({ 'workspace/x.txt': 'x' });
  const root = makeRoot();
  const a = planRepository(root, makeSpec(first.remote, first.sha));
  const bSpec = { ...makeSpec(second.remote, second.sha), location: 'altro' };
  fs.mkdirSync(path.join(root, 'altro/workspace'), { recursive: true });
  const b = planRepository(root, bSpec);
  assert.throws(() => applyRepositories(root, [a, b], () => {}), new Error('Conflitto Headroom: workspace esiste già in altro'));
  assert.equal(fs.existsSync(path.join(root, 'sub')), false);
  assert.deepEqual(fs.readdirSync(path.join(root, 'altro')), ['workspace']);
  assert.deepEqual(fs.readdirSync(path.join(root, 'altro/workspace')), []);
});

test('rollback con due repository: voci unite e cartella creata', () => {
  const first = makeRemote();
  const second = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const a = planRepository(root, makeSpec(first.remote, first.sha));
  const bSpec = { ...makeSpec(second.remote, second.sha), location: 'altro' };
  fs.mkdirSync(path.join(root, 'altro/workspace'), { recursive: true });
  fs.writeFileSync(path.join(root, 'altro/workspace/d'), 'u');
  const b = planRepository(root, bSpec);
  assert.throws(() => applyRepositories(root, [a, b], () => { throw Error('boom'); }), new Error('boom'));
  assert.equal(fs.existsSync(path.join(root, 'sub/headroom')), false);
  assert.deepEqual(fs.readdirSync(path.join(root, 'altro')), ['workspace']);
  assert.equal(fs.readFileSync(path.join(root, 'altro/workspace/d'), 'utf8'), 'u');
});

test('esclusioni condivise: un solo file con entrambe le voci', () => {
  const first = makeRemote();
  const second = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const a = planRepository(root, makeSpec(first.remote, first.sha));
  const b = planRepository(root, { ...makeSpec(second.remote, second.sha), location: 'altro' });
  const writes = [];
  applyRepositories(root, [a, b], (file, text) => { writes.push([file, text]); fs.writeFileSync(file, text); });
  assert.equal(writes.length, 1);
  assert.ok(writes[0][1].endsWith('\n/sub/headroom/\n/altro/\n'));
});

test('ignoreCheckouts: scrittura, aggiunta, duplicati, CRLF e file non regolare', () => {
  const dir = temp();
  const file = path.join(dir, 'a', 'b', 'exclude');
  const writes = [];
  const write = (f, text, mode) => { writes.push([text, mode]); fs.writeFileSync(f, text); };
  ignoreCheckouts(file, ['/x/', '/y/'], write);
  assert.deepEqual(writes.pop(), ['/x/\n/y/\n', undefined]);
  ignoreCheckouts(file, ['/x/', '/y/'], write);
  assert.equal(writes.length, 0);
  ignoreCheckouts(file, ['/x/', '/z/'], write);
  const [text, mode] = writes.pop();
  assert.equal(text, '/x/\n/y/\n/z/\n');
  assert.equal(mode, fs.statSync(file).mode);
  fs.writeFileSync(file, '# c');
  ignoreCheckouts(file, ['/x/'], write);
  assert.equal(writes.pop()[0], '# c\n/x/\n');
  fs.writeFileSync(file, '/x/\r\n/y/\r\n');
  ignoreCheckouts(file, ['/x/', '/y/'], write);
  assert.equal(writes.length, 0);
  fs.writeFileSync(file, '');
  ignoreCheckouts(file, ['/x/'], write);
  assert.equal(writes.pop()[0], '/x/\n');
  const folder = path.join(dir, 'cartella');
  fs.mkdirSync(folder);
  assert.throws(() => ignoreCheckouts(folder, ['/x/'], write), new Error('File delle esclusioni Git non regolare: ' + folder));
});

test('planRepository: errore se il percorso exclude non e individuabile e root diversa dal toplevel', () => {
  const { remote, sha } = makeRemote();
  const outer = makeRoot();
  run(outer, ['init', '-q']);
  const inner = path.join(outer, 'inner');
  fs.mkdirSync(path.join(inner, '.claude-routing-backups'), { recursive: true });
  assert.equal(planRepository(inner, makeSpec(remote, sha)).exclude, null);
  const tracked = makeRoot();
  run(tracked, ['init', '-q']);
  fs.writeFileSync(path.join(tracked, '.gitignore'), 'sub/\n');
  assert.equal(planRepository(tracked, makeSpec(remote, sha)).exclude, null);
});

test('ECC senza progress si installa; download live fallito segnala il motivo mancante', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const plan = planRepository(root, { ...makeSpec(remote, sha), name: 'ECC', location: 'ecc' });
  applyRepositories(root, [plan], () => {});
  assert.equal(plan.report.status, 'installed');
  const bad = planRepository(root, { ...makeSpec(remote, sha), release: 'assente', location: 'altro' });
  const progress = () => {};
  progress.interactive = true;
  const stderr = process.stderr.write;
  process.stderr.write = () => true;
  try { assert.throws(() => applyRepositories(root, [bad], () => {}, progress), new Error('Download Headroom non riuscito: undefined')); }
  finally { process.stderr.write = stderr; }
});

test('inspect: revisione non SHA-1 non riconosciuta', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const folder = path.join(root, 'sub/headroom');
  fs.mkdirSync(folder, { recursive: true });
  run(folder, ['init', '-q', '--object-format=sha256']);
  fs.writeFileSync(path.join(folder, 'pyproject.toml'), 'name = "headroom-ai"\n');
  run(folder, ['add', '-A']);
  run(folder, ['commit', '-q', '-m', 'x']);
  run(folder, ['remote', 'add', 'origin', remote]);
  assert.match(run(folder, ['rev-parse', 'HEAD']), /^[a-f0-9]{64}$/);
  assert.throws(() => planRepository(root, makeSpec(remote, sha)), /non riconosciuto/);
});

test('rollback e pulizia tollerano percorsi gia spariti: arriva l\'errore originale', () => {
  const first = makeRemote();
  const root = makeRoot();
  run(root, ['init', '-q']);
  const plan = planRepository(root, makeSpec(first.remote, first.sha));
  const folder = path.join(root, 'sub/headroom');
  const backups = path.join(root, '.claude-routing-backups');
  const vanish = () => {
    fs.rmSync(folder, { recursive: true, force: true });
    for (const name of fs.readdirSync(backups)) fs.rmSync(path.join(backups, name), { recursive: true, force: true });
    throw Error('boom');
  };
  assert.throws(() => applyRepositories(root, [plan], vanish), new Error('boom'));
  const merged = makeRoot();
  run(merged, ['init', '-q']);
  const mergedFolder = path.join(merged, 'sub/headroom');
  fs.mkdirSync(path.join(mergedFolder, 'workspace'), { recursive: true });
  const plan2 = planRepository(merged, makeSpec(first.remote, first.sha));
  const vanishEntries = () => {
    for (const name of fs.readdirSync(mergedFolder)) if (name !== 'workspace') fs.rmSync(path.join(mergedFolder, name), { recursive: true, force: true });
    throw Error('boom');
  };
  assert.throws(() => applyRepositories(merged, [plan2], vanishEntries), new Error('boom'));
  assert.deepEqual(fs.readdirSync(mergedFolder), ['workspace']);
});

test('reportInstalled: solo ECC segnala il 100%', () => {
  const { remote, sha } = makeRemote();
  const root = makeRoot();
  const calls = [];
  const progress = (...args) => calls.push(args);
  const plan = planRepository(root, makeSpec(remote, sha));
  applyRepositories(root, [plan], () => {}, progress);
  assert.equal(calls.some(call => call[3] === 100), false);
  assert.equal(calls.length, 2);
  const ecc = planRepository(root, { ...makeSpec(remote, sha), name: 'ECC', location: 'ecc' });
  calls.length = 0;
  applyRepositories(root, [ecc], () => {}, progress);
  assert.deepEqual(calls.at(-1), ['ECC: repository installato nel progetto.', undefined, 'ECC', 100]);
  assert.equal(calls.filter(call => call[3] === 100).length, 1);
});

test('canonicalRoot: usa la grafia su disco solo se cambiano le sole maiuscole', () => {
  const fake = (typed, native) => Object.assign(() => typed, { native: () => { if (native instanceof Error) throw native; return native; } });
  assert.equal(canonicalRoot('x', fake('C:\\git\\test', 'C:\\git\\TEST')), 'C:\\git\\TEST');
  assert.equal(canonicalRoot('x', fake('Z:\\progetto', '\\\\server\\share\\progetto')), 'Z:\\progetto');
  assert.equal(canonicalRoot('x', fake('C:\\git\\test', Error('native assente'))), 'C:\\git\\test');
  assert.equal(canonicalRoot('x', fake('/a/b', '/a/b')), '/a/b');
  const dir = temp();
  assert.equal(canonicalRoot(dir), fs.realpathSync(dir));
});
