const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');
// Isola il test dall'installazione Caronte dello sviluppatore.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kit extra config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));

const real = path.resolve(__dirname, '..');
const extra = ['tools/ub-quality/ub-quality.cjs', 'tools/ub-quality/bail-runner.cjs', 'docs/Caronte_Autopilota.md',
  'tools/formal-tools/formal-tools.cjs', 'tools/formal-tools/zip.cjs', 'docs/Caronte_Formale.md',
  'formal/synthesis/check.cjs', 'formal/synthesis/reservation-check.cjs', 'formal/synthesis/budget-enumerate.cjs',
  'formal/synthesis/reservation.cjs', 'formal/synthesis/translation.cjs', 'formal/synthesis/core.cjs',
  'formal/synthesis/replay.cjs', 'formal/synthesis/b01.cjs', 'formal/synthesis/obligations.cjs',
  'formal/synthesis/spec.cjs', 'formal/synthesis/b01-source.json', 'formal/synthesis/scope.json',
  'evidence/F01.02.04/snapshot.json'];
const delivery = '.claude/routing/delivery.cjs';
const sha = buffer => crypto.createHash('sha256').update(buffer).digest('hex');

function temporary(t, prefix) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
// Copia ricorsiva per contenuto: nessun symlink, mai scritture sul file originale.
function copyContent(from, to) {
  if (fs.statSync(from).isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const n of fs.readdirSync(from)) copyContent(path.join(from, n), path.join(to, n));
  } else fs.writeFileSync(to, fs.readFileSync(from), { mode: fs.statSync(from).mode });
}
// Copia di lavoro del kit, senza symlink, test, git e stato ICM.
function kitCopy(t) {
  const dir = temporary(t, 'kit extra kit-');
  for (const name of fs.readdirSync(real)) {
    const from = path.join(real, name);
    const wanted = (name.endsWith('.cjs') || name === 'previous-files.json' || name === 'CLAUDE.md') && fs.statSync(from).isFile();
    if (wanted || ['.claude', 'tools', 'docs'].includes(name)) copyContent(from, path.join(dir, name));
  }
  for (const rel of extra.filter(name => name.startsWith('formal/') || name.startsWith('evidence/'))) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    copyContent(path.join(real, rel), target);
  }
  return dir;
}
const read = (root, rel) => fs.readFileSync(path.join(root, rel));

test('A10 asset extra installati identici al kit e ub-quality si avvia nel progetto', t => {
  const { install } = require('../install.cjs');
  const root = temporary(t, 'kit extra project-');
  install(root, false, null, true);
  for (const rel of extra) assert.deepEqual(read(root, rel), read(real, rel), rel);
  const run = spawnSync(process.execPath, [path.join(root, extra[0]), '--check'], { cwd: root, encoding: 'utf8' });
  assert.doesNotMatch(run.stdout + run.stderr, /Cannot find module/);
});

test('A10b extraAssets esportato con i soli asset previsti', () => {
  const { extraAssets, kitAsset } = require('../install.cjs');
  assert.deepEqual([...extraAssets].sort(), [...extra].sort());
  assert.equal(kitAsset('tools/ub-quality/ub-quality.cjs'), true);
  assert.equal(kitAsset('tools/ub-quality/bail-runner.cjs'), true);
  assert.equal(kitAsset('tools/ub-quality/altro.cjs'), false);
  assert.equal(kitAsset('docs/Altro.md'), false);
});

test('A11 snapshotAt include gli asset extra dalla revisione git', t => {
  const kit = kitCopy(t);
  const git = (...args) => execFileSync('git', args, { cwd: kit, stdio: 'pipe' }).toString().trim();
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
  const code = `const s=require(${JSON.stringify(path.join(kit, 'auto-update.cjs'))}).snapshotAt(process.argv[1]);` +
    'process.stdout.write(JSON.stringify(Object.fromEntries([...s.files].filter(([p])=>' + JSON.stringify(extra) + '.includes(p)).map(([p,b])=>[p,b.toString("base64")]))))';
  const out = execFileSync(process.execPath, ['-e', code, git('rev-parse', 'HEAD')], { cwd: kit }).toString();
  const files = JSON.parse(out);
  for (const rel of extra) {
    assert.ok(Object.hasOwn(files, rel), rel);
    assert.deepEqual(Buffer.from(files[rel], 'base64'), read(kit, rel), rel);
  }
});

test('A11b installazione e aggiornamento automatico applicano i byte delle due revisioni', t => {
  const kit = kitCopy(t), root = temporary(t, 'kit extra upgrade-');
  const git = (...args) => execFileSync('git', args, { cwd: kit, stdio: 'pipe' }).toString().trim();
  const forbidden = ['formal/synthesis/scope-v2.json', 'formal/experiment/private.json', 'evidence/F01.02.04/private.json'];
  for (const rel of forbidden) { const file = path.join(kit, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'private fixture'); }
  git('init', '-q'); git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
  const updater = require(path.join(kit, 'auto-update.cjs'));
  const old = updater.snapshotAt(git('rev-parse', 'HEAD'));
  updater.installFromCheckout(root, false, null, true);
  for (const rel of extra) assert.deepEqual(read(root, rel), old.files.get(rel), rel);
  for (const rel of forbidden) { assert.equal(old.files.has(rel), false, rel); assert.equal(fs.existsSync(path.join(root, rel)), false, rel); }
  const changed = 'formal/synthesis/scope.json';
  fs.appendFileSync(path.join(kit, changed), '\n');
  git('add', changed); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'update');
  const next = updater.snapshotAt(git('rev-parse', 'HEAD'));
  assert.notDeepEqual(next.files.get(changed), old.files.get(changed));
  const result = updater.updateProject(root);
  assert.equal(result.revision, next.revision);
  assert.equal(updater.installedRevision(root), next.revision);
  for (const rel of extra) assert.deepEqual(read(root, rel), next.files.get(rel), rel);
  for (const rel of forbidden) { assert.equal(next.files.has(rel), false, rel); assert.equal(fs.existsSync(path.join(root, rel)), false, rel); }
});

test('A12 hash noti: la versione precedente degli asset del banco non genera conflitto', t => {
  const known = JSON.parse(read(real, 'previous-files.json')).sidebarHashes;
  assert.ok(known['.claude/routing/CONSEGNA.md'].includes('2989af55f89205d68eb014a7a43951c936906e70680f2b32b202ed86cf79d2a8'));
  assert.ok(known[delivery].includes('c7f3bf47291162c83f4dc4be542677d2edd0d5a9be83aea87bbb0c6f8a949407'));
  assert.ok(known['tools/ub-quality/ub-quality.cjs'].includes('d1ad734f7e9d4c176be98b048c77d96bc9c3ee82a9d2bd356a6c9e6f63aceeb2'));
  const kit = kitCopy(t);
  const old = Buffer.from('// versione precedente di delivery\n');
  const file = path.join(kit, 'previous-files.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.sidebarHashes[delivery].push(sha(old));
  fs.writeFileSync(file, JSON.stringify(data));
  const { install } = require(path.join(kit, 'install.cjs'));
  const place = content => {
    const root = temporary(t, 'kit extra old-');
    fs.mkdirSync(path.join(root, '.claude/routing'), { recursive: true });
    fs.writeFileSync(path.join(root, delivery), content);
    return root;
  };
  const clean = place(old);
  install(clean, false, null, true);
  assert.deepEqual(read(clean, delivery), read(kit, delivery));
  const custom = place(Buffer.concat([old, Buffer.from('x')]));
  assert.throws(() => install(custom, false, null, true), /Conflitto, file personalizzato: \.claude\/routing\/delivery\.cjs/);
});

// Chiusura transitiva dei require relativi degli asset extra .cjs/.js: restituisce i file non distribuiti.
function undistributedRequires(root) {
  const { kitAsset } = require(path.join(root, 'install.cjs'));
  const pattern = /require\(\s*(['"])(\.\.?\/[^'"]*)\1\s*\)/g;
  const queue = extra.filter(rel => /\.(?:cjs|js)$/.test(rel));
  const seen = new Set(queue);
  const problems = [];
  while (queue.length) {
    const from = queue.shift();
    if (!fs.existsSync(path.join(root, from))) { problems.push(from + ' mancante'); continue; }
    const source = fs.readFileSync(path.join(root, from), 'utf8');
    for (const match of source.matchAll(pattern)) {
      const rel = path.posix.normalize(path.posix.join(path.posix.dirname(from), match[2]));
      const found = [rel, rel + '.cjs', rel + '.js'].find(c => fs.existsSync(path.join(root, c)) && fs.statSync(path.join(root, c)).isFile());
      if (!found || !kitAsset(found)) problems.push(`${from} richiede ${found || rel}, non distribuito`);
      else if (!seen.has(found)) { seen.add(found); queue.push(found); }
    }
  }
  return problems;
}

test('A13 require relativi degli asset extra risolti in file distribuiti', t => {
  assert.deepEqual(undistributedRequires(real), []);
  const kit = kitCopy(t);
  const wrapper = path.join(kit, 'tools/ub-quality/ub-quality.cjs');
  fs.appendFileSync(wrapper, "\r\nrequire( \"./non-distribuito.cjs\" );\r\nrequire('node:fs');\r\nrequire('modulo-esterno');\r\n");
  fs.writeFileSync(path.join(kit, 'tools/ub-quality/non-distribuito.cjs'), '');
  assert.deepEqual(undistributedRequires(kit), ['tools/ub-quality/ub-quality.cjs richiede tools/ub-quality/non-distribuito.cjs, non distribuito']);
});

test('D1 modelli formali fuori dalla distribuzione del kit, strumenti dentro', () => {
  const { kitAsset } = require('../install.cjs');
  for (const rel of ['formal/gate.cjs', 'formal/properties.json', 'formal/synthesis/scope-v2.json',
    'formal/synthesis/evidence.cjs', 'formal/synthesis/README-obligations.md', 'formal/synthesis/archive/private.json',
    'evidence/F01.02.04/secret.json', 'evidence/F06.01.partial/01.json', 'tools/formal-tools/altro.cjs']) {
    assert.equal(kitAsset(rel), false, rel);
  }
});

test('D2 configurazione formale locale fuori dalla distribuzione', () => {
  const { kitAsset } = require('../install.cjs');
  assert.equal(kitAsset('.claude/formal.local.json'), false);
  assert.equal(kitAsset('.claude/Formal.Local.json'), false);
  assert.equal(kitAsset('.claude/routing/formal/config.cjs'), true);
});
