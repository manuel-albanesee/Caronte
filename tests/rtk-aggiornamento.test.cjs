const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
// Isola il test dall'installazione Caronte dello sviluppatore.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk aggiornamento config-'));
process.env.CLAUDE_CONFIG_DIR = CONFIG_DIR;
test.after(() => fs.rmSync(CONFIG_DIR, { recursive: true, force: true }));
const { CARONTE_ALLOW, CARONTE_ASK, OBSOLETE_ALLOW } = require('../rtk-permissions.cjs');
const { tempDir: temporary } = require('./helpers/formal-lab.cjs');
const { OBSOLETE_ASK_RTK, all, settingsOf, textOf, present, absent, withUser, oldProject, expectMigrated } = require('./helpers/rtk-project.cjs');

// Copia di lavoro del kit come repository Git temporaneo, senza symlink.
function kitRepository(t) {
  const kit = temporary(t);
  const real = path.resolve(__dirname, '..');
  for (const name of fs.readdirSync(real)) {
    const from = path.join(real, name);
    const wanted = (name.endsWith('.cjs') || name === 'previous-files.json' || name === 'CLAUDE.md') && fs.statSync(from).isFile();
    if (wanted || ['.claude', 'tools', 'docs'].includes(name)) fs.cpSync(from, path.join(kit, name), { recursive: true, dereference: true });
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: kit, stdio: 'pipe' }).toString().trim();
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  return { kit, git };
}

test('il vero updateProject toglie le regole obsolete, aggiunge le attuali e conserva quelle utente', t => {
  const { kit, git } = kitRepository(t);
  const project = temporary(t);
  const { installFromCheckout, updateProject: update } = require(path.join(kit, 'auto-update.cjs'));
  installFromCheckout(project, false, null, true);
  assert.ok(present(settingsOf(project).permissions.allow, CARONTE_ALLOW));
  withUser(project, ['Read', ...OBSOLETE_ALLOW], ['Write', ...OBSOLETE_ASK_RTK]);
  const rel = '.claude/routing/CONSEGNA.md';
  fs.appendFileSync(path.join(kit, rel), '\nRiga di aggiornamento.\n');
  git('commit', '-qam', 'aggiornamento');
  const result = update(project);
  assert.match(result.revision, /^[0-9a-f]{40}$/);
  assert.equal(result.revision, git('rev-parse', 'HEAD'));
  assert.match(fs.readFileSync(path.join(project, rel), 'utf8'), /Riga di aggiornamento\./);
  const after = settingsOf(project).permissions;
  assert.equal(after.allow[0], 'Read');
  assert.equal(after.ask[0], 'Write');
  assert.ok(present(after.allow, CARONTE_ALLOW));
  assert.ok(present(after.ask, CARONTE_ASK));
  assert.ok(absent(after.allow, all) && absent(after.ask, all));
  const before = textOf(project);
  update(project);
  assert.equal(textOf(project), before);
});

test('il vero updateProject porta la registrazione vecchia di GateGuard a ^Bash$ con due argomenti dopo un commit nel kit', t => {
  const { kit, git } = kitRepository(t);
  const project = temporary(t);
  const { installFromCheckout, updateProject: update } = require(path.join(kit, 'auto-update.cjs'));
  installFromCheckout(project, false, null, true);
  oldProject(t, project);
  fs.appendFileSync(path.join(kit, '.claude/routing/CONSEGNA.md'), '\nRiga di aggiornamento.\n');
  git('commit', '-qam', 'aggiornamento');
  const result = update(project);
  assert.equal(result.revision, git('rev-parse', 'HEAD'));
  expectMigrated(project);
});
