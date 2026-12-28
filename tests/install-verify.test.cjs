'use strict';
// Verifica dell'installazione: root canonica, Java da tools.java, registro dei plugin ECC. Nessuna rete, nessun clone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { tempDir, put } = require('./helpers/formal-lab.cjs');

for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_') || key === 'CLAUDE_PROJECT_DIR') delete process.env[key];
const TOP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-verify-')));
process.env.CLAUDE_CONFIG_DIR = path.join(TOP, 'config');
test.after(() => fs.rmSync(TOP, { recursive: true, force: true }));
const { install } = require('../install.cjs');
const { canonicalRoot } = require('../repository-setup.cjs');
const { planFormal } = require('../formal-setup.cjs');
const { planEcc } = require('../ecc-setup.cjs');
const formalTools = require('../tools/formal-tools/formal-tools.cjs');

const folder = name => fs.mkdtempSync(path.join(TOP, name + '-'));

test('canonicalRoot: usa la grafia su disco solo se cambiano le sole maiuscole', () => {
  const fake = (typed, onDisk) => Object.assign(() => typed, { native: () => { if (onDisk instanceof Error) throw onDisk; return onDisk; } });
  assert.equal(canonicalRoot('x', fake('C:\\git\\test', 'C:\\git\\TEST')), 'C:\\git\\TEST');
  assert.equal(canonicalRoot('x', fake('Z:\\progetto', '\\\\server\\share\\progetto')), 'Z:\\progetto');
  assert.equal(canonicalRoot('x', fake('C:\\git\\test', Error('native assente'))), 'C:\\git\\test');
  assert.equal(canonicalRoot('x', fake('/a/b', '/a/b')), '/a/b');
  const dir = folder('canonica');
  assert.equal(canonicalRoot(dir), fs.realpathSync(dir));
});

test('canonicalRoot: una cartella raggiunta da un symlink dà il percorso reale', t => {
  const dir = folder('reale');
  const link = path.join(TOP, 'collegamento');
  try { fs.symlinkSync(dir, link, 'junction'); } catch { return t.skip('symlink non creabile'); }
  assert.equal(canonicalRoot(link), fs.realpathSync(dir));
});

test('install: la stessa cartella con altre maiuscole non cambia nulla', t => {
  const root = folder('Maiuscole');
  install(root, false, null, true);
  const other = path.join(path.dirname(root), path.basename(root).toUpperCase());
  if (other === root || !fs.existsSync(other)) return t.skip('file system che distingue le maiuscole');
  assert.deepEqual(install(other, true, null, true).changed, []);
});

test('install: la cartella del kit è rifiutata', () => {
  assert.throws(() => install(path.resolve(__dirname, '..'), true), /non la cartella del kit/);
});

test('install: con percorso relativo o symlink le impronte vanno nel backup giusto', t => {
  const root = folder('impronte');
  put(root, 'CLAUDE.md', 'versione precedente\n');
  const link = path.join(TOP, 'impronte-link');
  let linked = true;
  try { fs.symlinkSync(root, link, 'junction'); } catch { linked = false; }
  const cwd = process.cwd();
  t.after(() => process.chdir(cwd));
  const targets = [path.relative(cwd, root), ...(linked ? [link] : [])];
  for (const [index, target] of targets.entries()) {
    put(root, 'CLAUDE.md', 'versione ' + index + '\n');
    const result = install(target, false, null, true);
    assert.ok(result.backup, 'backup per ' + target);
    const manifest = JSON.parse(fs.readFileSync(path.join(root, result.backup, 'manifest.json'), 'utf8'));
    assert.equal(manifest.version, 2);
    assert.ok(manifest.entries.length > 0);
    assert.ok(manifest.entries.every(entry => /^[0-9a-f]{64}$/.test(entry.installed)));
  }
});

test('planFormal: Java si legge da tools.java del vero check', t => {
  const root = tempDir(t);
  const real = run => planFormal({ tools: { check: () => formalTools.check({ root, run, env: {} }) } });
  const withJava = real(() => ({ status: 0, stdout: '', stderr: 'openjdk version "21.0.1" 2023-10-17' }));
  assert.equal(withJava.java, 'present');
  assert.equal(withJava.warning, undefined);
  const without = real(() => ({ status: 1, error: Error('assente'), stdout: '', stderr: '' }));
  assert.equal(without.java, 'missing');
  assert.match(without.warning, /Java 11/);
});

test('planFormal: con un solo strumento presente lo stato è planned', () => {
  const onlyZ3 = planFormal({ tools: { check: () => ({ tools: { z3: '/z3', jar: null, java: 'java' } }) } });
  assert.deepEqual(onlyZ3, { status: 'planned', z3: 'present', tla: 'planned', java: 'present' });
  const onlyJar = planFormal({ tools: { check: () => ({ tools: { z3: null, jar: '/tla.jar', java: 'java' } }) } });
  assert.deepEqual(onlyJar, { status: 'planned', z3: 'planned', tla: 'present', java: 'present' });
});

// ---------------------------------------------------------------- registro dei plugin ECC
function eccCopy(t, valid = true) {
  const dir = tempDir(t);
  if (valid) {
    put(dir, '.claude-plugin/plugin.json', { name: 'ecc' });
    put(dir, 'scripts/hooks/gateguard-fact-force.js', '');
  }
  return dir;
}
function eccScenario(t, registry) {
  const config = tempDir(t), root = tempDir(t);
  const previous = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = config;
  t.after(() => { process.env.CLAUDE_CONFIG_DIR = previous; });
  if (typeof registry === 'string') put(config, 'plugins/installed_plugins.json', registry);
  else if (registry) put(config, 'plugins/installed_plugins.json', { version: 2, plugins: registry(root) });
  const { report } = planEcc(root, {}, { enabledPlugins: { 'ecc@ecc': true } });
  return report;
}
const entries = list => () => ({ 'ecc@ecc': list });

test('planEcc: scope local e project con projectPath uguale danno external con installPath reale', t => {
  for (const scope of ['local', 'project']) {
    const install = eccCopy(t);
    const report = eccScenario(t, root => ({ 'ecc@ecc': [{ scope, projectPath: root, installPath: install }] }));
    assert.deepEqual([report.status, report.path], ['external', fs.realpathSync(install)]);
  }
});

test('planEcc: projectPath di un altro progetto, non stringa o rimosso viene saltato', t => {
  const other = tempDir(t), install = eccCopy(t);
  const gone = path.join(tempDir(t), 'rimosso');
  for (const projectPath of [other, 42, gone, undefined]) {
    const report = eccScenario(t, entries([{ scope: 'local', projectPath, installPath: install }]));
    assert.notEqual(report.status, 'external', String(projectPath));
  }
});

test('planEcc: scope user senza projectPath viene trovato, local ha la precedenza', t => {
  const user = eccCopy(t), local = eccCopy(t);
  assert.equal(eccScenario(t, entries([{ scope: 'user', installPath: user }])).path, fs.realpathSync(user));
  const report = eccScenario(t, root => ({ 'ecc@ecc': [
    { scope: 'user', installPath: user }, { scope: 'local', projectPath: root, installPath: local }] }));
  assert.equal(report.path, fs.realpathSync(local));
});

test('planEcc: installPath relativo, non stringa o senza manifest si salta e si prova il successivo', t => {
  const good = eccCopy(t), bare = eccCopy(t, false);
  for (const installPath of ['relativo/ecc', 7, bare, undefined]) {
    const report = eccScenario(t, entries([{ scope: 'user', installPath }, { scope: 'user', installPath: good }]));
    assert.equal(report.path, fs.realpathSync(good), String(installPath));
  }
});

test('planEcc: registro senza voci valide lascia il checkout del progetto', t => {
  const install = eccCopy(t);
  const registries = [
    entries([null]), () => ({ 'ecc@ecc': { scope: 'user', installPath: install } }), () => ({ 'ecc@ecc': 'x' }),
    () => ({}), '{}', '{non json', 'null', null,
  ];
  for (const registry of registries) assert.notEqual(eccScenario(t, registry).status, 'external');
});
