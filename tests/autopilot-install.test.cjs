const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
const { kitAsset, install } = require('../install.cjs');

const kit = fs.realpathSync(path.resolve(__dirname, '..'));
const ORIGIN = '9b69fd9';
const git = (...args) => execFileSync('git', args, { cwd: kit, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const hasOrigin = () => { try { execFileSync('git', ['cat-file', '-e', ORIGIN], { cwd: kit, stdio: 'ignore' }); return true; } catch { return false; } };
const norm = (text) => text.replace(/\r\n/g, '\n');
const sha = (text) => crypto.createHash('sha256').update(norm(text)).digest('hex');
const read = (p) => fs.readFileSync(p, 'utf8');
const previousFiles = () => JSON.parse(read(path.join(kit, 'previous-files.json')));
const POLICY = '.claude/routing/policy.cjs';
const PANEL = '.claude/skills/caronte-panel/hooks/hooks.json';

function withProject(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot proj-'));
  try { return fn(fs.realpathSync(root)); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
const run = (root, options) => install(root, false, null, true, options);

test('C1 sidebarHashes include gli hash a 9b69fd9 dei file kit cambiati dopo', (t) => {
  if (!hasOrigin()) { t.skip('commit ' + ORIGIN + ' assente nel clone'); return; }
  const previous = previousFiles();
  assert.strictEqual(previous.autopilotHashes, undefined);
  const expected = {};
  for (const rel of git('diff', '--name-only', ORIGIN).split('\n').map((s) => s.trim()).filter(Boolean).sort()) {
    if (!kitAsset(rel) || !fs.existsSync(path.join(kit, rel))) continue;
    let old;
    try { old = git('show', ORIGIN + ':' + rel); } catch { continue; }
    if (sha(old) !== sha(read(path.join(kit, rel)))) expected[rel] = sha(old);
  }
  assert.ok(expected[POLICY] && expected['.claude/hooks/coordinator-stop.cjs']);
  for (const [rel, digest] of Object.entries(expected)) assert.ok(previous.sidebarHashes[rel].includes(digest), rel);
});

test('C2 file kit con hash rilasciato a 9b69fd9 si aggiorna senza conflitto, anche con CRLF', (t) => {
  if (!hasOrigin()) { t.skip('commit ' + ORIGIN + ' assente nel clone'); return; }
  const old = git('show', ORIGIN + ':' + POLICY);
  assert.ok(previousFiles().sidebarHashes[POLICY].includes(sha(old)));
  for (const text of [old, old.replace(/\n/g, '\r\n')]) withProject((root) => {
    run(root);
    const target = path.join(root, POLICY);
    fs.writeFileSync(target, text);
    assert.ok(run(root).changed.includes(POLICY));
    assert.strictEqual(read(target), read(path.join(kit, POLICY)));
  });
});

test('C3 prima installazione e riesecuzione: file assente creato, identico invariato', () => withProject((root) => {
  assert.ok(run(root).changed.includes(POLICY));
  assert.strictEqual(read(path.join(root, POLICY)), read(path.join(kit, POLICY)));
  assert.deepStrictEqual(run(root).changed, []);
}));

test('C4 file personalizzato: conflitto senza modifiche; pannello sidebar salvato in backup', () => withProject((root) => {
  run(root);
  const target = path.join(root, POLICY);
  fs.writeFileSync(target, 'personalizzato\n');
  assert.throws(() => run(root), new RegExp('Conflitto, file personalizzato: ' + POLICY.replace(/[.\/]/g, '\\$&')));
  assert.strictEqual(read(target), 'personalizzato\n');
  fs.writeFileSync(target, read(path.join(kit, POLICY)));
  const panel = path.join(root, PANEL);
  fs.writeFileSync(panel, 'personalizzato\n');
  const result = run(root);
  assert.deepStrictEqual(result.backedUpSidebar, [PANEL]);
  assert.strictEqual(read(panel), read(path.join(kit, PANEL)));
  assert.strictEqual(read(path.join(root, result.backup, PANEL)), 'personalizzato\n');
}));

test('C5 installedFiles noto aggiorna senza conflitto, anche con CRLF', () => {
  const content = Buffer.from('versione installata\r\n');
  for (const before of [content, Buffer.from('versione installata\n')]) withProject((root) => {
    run(root);
    const target = path.join(root, POLICY);
    fs.writeFileSync(target, before);
    assert.ok(run(root, { installedFiles: new Map([[POLICY, content]]) }).changed.includes(POLICY));
    assert.strictEqual(read(target), read(path.join(kit, POLICY)));
  });
});
