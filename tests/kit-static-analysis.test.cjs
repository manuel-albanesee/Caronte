const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const { put, tmpDir } = require('./helpers/lint-fixture.cjs');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const tmp = p => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), p)));
process.env.CLAUDE_CONFIG_DIR = tmp('kit static config-');
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));

const real = fs.realpathSync.native(path.resolve(__dirname, '..'));
function listFiles(root, folder) {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => {
    if (entry.name === 'node_modules') return [];
    const rel = folder + '/' + entry.name;
    if (entry.isDirectory()) return listFiles(root, rel);
    return entry.isFile() ? [rel] : [];
  });
}
const files = listFiles(real, 'tools/static-analysis');

function temporary(t, prefix) {
  const p = tmp(prefix);
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
function copyContent(from, to) {
  if (fs.statSync(from).isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const n of fs.readdirSync(from)) copyContent(path.join(from, n), path.join(to, n));
  } else fs.writeFileSync(to, fs.readFileSync(from), { mode: fs.statSync(from).mode });
}

test('D1 ogni file tracciato di tools/static-analysis e un asset', () => {
  const { kitAsset } = require('../install.cjs');
  for (const need of ['lint.cjs', 'lint-tools.cjs', 'eslint/package.json', 'eslint/package-lock.json']) {
    assert.ok(files.includes('tools/static-analysis/' + need), need);
  }
  for (const rel of files) assert.equal(kitAsset(rel), true, rel);
  assert.equal(kitAsset('.caronte/lint/eslint-baseline.json'), false);
  assert.equal(kitAsset('tools/static-analysis/eslint/node_modules/x.js'), false);
});

test('D2 install copia i file identici e D3 lint senza argomenti esce 2', t => {
  const { install } = require('../install.cjs');
  const root = temporary(t, 'kit static project-');
  install(root, false, null, true);
  for (const rel of files) assert.deepEqual(fs.readFileSync(path.join(root, rel)), fs.readFileSync(path.join(real, rel)), rel);
  const run = spawnSync(process.execPath, ['tools/static-analysis/lint.cjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 2, run.stdout + run.stderr);
  assert.doesNotMatch(run.stdout + run.stderr, /Cannot find module/);
});

test('D4 snapshotAt include i file di static-analysis', t => {
  const kit = temporary(t, 'kit static kit-');
  for (const name of fs.readdirSync(real)) {
    const from = path.join(real, name);
    const wanted = (name.endsWith('.cjs') || name === 'previous-files.json' || name === 'CLAUDE.md') && fs.statSync(from).isFile();
    if (wanted || ['.claude', 'tools', 'docs'].includes(name)) copyContent(from, path.join(kit, name));
  }
  fs.rmSync(path.join(kit, 'tools/static-analysis/eslint/node_modules'), { recursive: true, force: true });
  const git = (...args) => execFileSync('git', args, { cwd: kit, stdio: 'pipe' }).toString().trim();
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
  const code = `const s=require(${JSON.stringify(path.join(kit, 'auto-update.cjs'))}).snapshotAt(process.argv[1]);` +
    'process.stdout.write(JSON.stringify([...s.files.keys()]))';
  const out = JSON.parse(execFileSync(process.execPath, ['-e', code, git('rev-parse', 'HEAD')], { cwd: kit }).toString());
  for (const rel of files) assert.ok(out.includes(rel), rel);
});

test('presentExtraAssets elenca asset singoli e static-analysis senza node_modules', t => {
  const { presentExtraAssets } = require('../install.cjs');
  const root = temporary(t, 'kit static present-');
  assert.deepEqual(presentExtraAssets(root), []);
  const put = rel => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), 'x');
  };
  put('tools/static-analysis/node_modules/x.js');
  assert.deepEqual(presentExtraAssets(root), []);
  put('tools/static-analysis/a.cjs');
  put('tools/static-analysis/eslint/b.json');
  assert.deepEqual(presentExtraAssets(root), ['tools/static-analysis/a.cjs', 'tools/static-analysis/eslint/b.json']);
  const single = temporary(t, 'kit static single-');
  fs.mkdirSync(path.join(single, 'docs'));
  fs.writeFileSync(path.join(single, 'docs/Caronte_Autopilota.md'), 'x');
  assert.deepEqual(presentExtraAssets(single), ['docs/Caronte_Autopilota.md']);
});

test('treeEntries filtra e rifiuta file non regolari', () => {
  const { treeEntries } = require('../auto-update.cjs');
  const row = (mode, type, oid, name) => `${mode} ${type} ${oid}\t${name}\0`;
  const tree = row('100644', 'blob', 'a1', 'tools/static-analysis/lint.cjs') + row('100755', 'blob', 'b2', '.claude/x.sh') +
    row('100644', 'blob', 'c3', 'README.md') + row('100644', 'blob', 'd4', 'CLAUDE.md');
  assert.deepEqual(treeEntries(tree, ['CLAUDE.md']), [
    { name: 'tools/static-analysis/lint.cjs', object: 'a1' }, { name: '.claude/x.sh', object: 'b2' }, { name: 'CLAUDE.md', object: 'd4' },
  ]);
  assert.deepEqual(treeEntries('', []), []);
  for (const [mode, type] of [['120000', 'blob'], ['160000', 'commit'], ['100644', 'commit']]) {
    assert.throws(() => treeEntries(row(mode, type, 'e5', '.claude/l'), []), { message: 'File Caronte non regolare: .claude/l' });
  }
});

test('blobRequest e readBlobs', () => {
  const { blobRequest, readBlobs } = require('../auto-update.cjs');
  const entries = [{ name: 'a', object: 'o1' }, { name: 'b', object: 'o2' }];
  assert.equal(blobRequest(entries), 'o1\no2\n');
  assert.equal(blobRequest([]), '');
  const out = Buffer.from('o1 blob 0\n\no2 blob 3\nx\ny\n');
  const files = readBlobs(entries, out);
  assert.deepEqual([...files.keys()], ['a', 'b']);
  assert.equal(files.get('a').length, 0);
  assert.equal(files.get('b').toString(), 'x\ny');
  const bad = [
    'oX blob 0\n\n', 'o1 tree 0\n\n', 'o1 blob abc\n\n', 'o1 blob -1\n\n', 'o1 blob 2\nab', 'o1 blob 1\nab\n',
  ];
  for (const text of bad) {
    assert.throws(() => readBlobs([entries[0]], Buffer.from(text)), { message: 'Oggetto Git Caronte non leggibile: a' }, text);
  }
});

test('kitAsset: regole una per una', () => {
  const { kitAsset } = require('../install.cjs');
  const ecc = '.claude/skills/ecc';
  const headroom = '.caronte/.headroom';
  assert.equal(kitAsset('tools/ub-quality/ub-quality.cjs'), true);
  assert.equal(kitAsset('tools/ptc-local/lint.cjs'), true);
  assert.equal(kitAsset('tools/ptc-local/reports/x.json'), false);
  assert.equal(kitAsset('tools/ptc-local/x.log'), false);
  assert.equal(kitAsset('.claude/routing/icm.cjs'), true);
  // Location ECC (dentro .claude): esatto, con barra e senza barra.
  assert.equal(kitAsset(ecc), false);
  assert.equal(kitAsset(ecc + '/x.cjs'), false);
  assert.equal(kitAsset(ecc + 'x.cjs'), true);
  // Location Headroom (fuori da .claude, quindi già esclusa dal prefisso): la regola sulla location non è mai l'unica ragione.
  assert.equal(kitAsset(headroom), false);
  assert.equal(kitAsset(headroom + '/x.cjs'), false);
  assert.equal(kitAsset(headroom + 'x.cjs'), false);
  assert.equal(kitAsset('.claude/settings.json'), false);
});

test('install su progetto già installato: due voci SessionStart, nessun doppione', () => {
  const home = tmpDir('lint-notice install home-');
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
  Object.assign(process.env, { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: tmpDir('lint-notice config-') });
  try {
    const { install } = require('../install.cjs');
    const root = tmpDir('lint-notice installed-');
    // progetto installato con la sola vecchia voce sync-dependencies
    put(root, '.claude/settings.local.json', JSON.stringify({
      hooks: { SessionStart: [{ matcher: '^(startup|resume)$', hooks: [{ type: 'command', command: 'node', args: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/sync-dependencies.cjs'], timeout: 125 }] }] },
    }));
    for (let i = 0; i < 2; i++) {
      install(root, false, null, true);
      const groups = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.local.json'), 'utf8')).hooks.SessionStart;
      const names = groups.flatMap(g => g.hooks.flatMap(h => h.args || [])).map(a => a.split('/').pop());
      assert.deepEqual(names.filter(n => n === 'sync-dependencies.cjs'), ['sync-dependencies.cjs']);
      assert.deepEqual(names.filter(n => n === 'lint-notice.cjs'), ['lint-notice.cjs']);
      assert.equal(groups.length, 2);
    }
    assert.ok(fs.existsSync(path.join(root, '.claude/hooks/lint-notice.cjs')));
    assert.ok(fs.existsSync(path.join(root, '.claude/skills/correggi-lint/SKILL.md')));
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
