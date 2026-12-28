const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
// Isola il test dall'installazione Caronte dello sviluppatore.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk allow config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
const { CARONTE_ALLOW, CARONTE_ASK, OBSOLETE_ALLOW, syncPermissions } = require('../rtk-permissions.cjs');
const { install, knownHashes } = require('../install.cjs');

const local = '.claude/settings.local.json';
const OBSOLETE_ASK_RTK = [
  'Bash(node *delivery.cjs apply:*)', 'PowerShell(node *delivery.cjs apply:*)',
  'Bash(node *caronte.cjs isolate enable:*)', 'Bash(node *caronte.cjs isolate disable:*)',
  'PowerShell(node *caronte.cjs isolate enable:*)', 'PowerShell(node *caronte.cjs isolate disable:*)',
  'Bash(rtk node *delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply:*)',
];
const all = [...OBSOLETE_ALLOW, ...OBSOLETE_ASK_RTK];

function temporary(t) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk allow-'));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
const settingsOf = root => JSON.parse(fs.readFileSync(path.join(root, local), 'utf8'));
const textOf = root => fs.readFileSync(path.join(root, local), 'utf8');
function present(list, rules) { return rules.every(rule => list.includes(rule)); }
function absent(list, rules) { return rules.every(rule => !list.includes(rule)); }
function withUser(root, allow, ask) {
  const file = path.join(root, local);
  const settings = fs.existsSync(file) ? settingsOf(root) : {};
  settings.permissions = { allow: [...allow, ...(settings.permissions?.allow ?? [])], ask: [...ask, ...(settings.permissions?.ask ?? [])] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings));
}

test('le regole consentite sono 3 uniche, senza rtk, apply/check/discard/remove/--ou e senza * fuori da :*', () => {
  assert.equal(CARONTE_ALLOW.length, 3);
  assert.equal(new Set(CARONTE_ALLOW).size, 3);
  assert.equal(CARONTE_ASK.length, 6);
  assert.equal(new Set(CARONTE_ASK).size, 6);
  for (const rule of CARONTE_ALLOW) {
    assert.match(rule, /^Bash\(.+:\*\)$/, rule);
    assert.doesNotMatch(rule, /rtk|apply|check|discard|remove|--ou/, rule);
    assert.equal(rule.slice(0, -3).includes('*'), false, rule);
  }
  assert.deepEqual(CARONTE_ALLOW, ['plan', 'review', 'handoff'].map(c => `Bash(node .claude/routing/delivery.cjs ${c}:*)`));
  assert.deepEqual(CARONTE_ASK, [
    'Bash(rtk git *--ou*)', 'Bash(git *--ou*)',
    'Bash(rtk node .claude/routing/delivery.cjs apply:*)', 'Bash(rtk node *delivery.cjs apply*)',
    'Bash(rtk proxy node .claude/routing/delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply*)',
  ]);
});

test('le regole obsolete sono 11 uniche e tutte con rtk; nessuna coincide con le attuali', () => {
  assert.equal(OBSOLETE_ALLOW.length, 11);
  assert.equal(new Set(OBSOLETE_ALLOW).size, 11);
  assert.deepEqual(OBSOLETE_ALLOW.slice(0, 5), ['git status', 'git log', 'git show', 'git ls-files', 'git diff'].map(c => `Bash(rtk ${c}:*)`));
  assert.deepEqual(OBSOLETE_ALLOW.slice(5, 8), ['plan', 'review', 'handoff'].map(c => `Bash(rtk node .claude/routing/delivery.cjs ${c}:*)`));
  assert.deepEqual(OBSOLETE_ALLOW.slice(8), ['plan', 'review', 'handoff'].map(c => `Bash(rtk proxy node .claude/routing/delivery.cjs ${c}:*)`));
  for (const rule of OBSOLETE_ALLOW) assert.match(rule, /^Bash\(rtk /, rule);
  assert.ok(absent(CARONTE_ALLOW, OBSOLETE_ALLOW));
});

test('syncPermissions: unione idempotente, regole utente in ordine, nessun duplicato, seconda applicazione senza cambi', () => {
  const settings = { permissions: { allow: ['Read', CARONTE_ALLOW[1], 'Edit'], ask: ['Write'] }, model: 'm' };
  syncPermissions(settings);
  assert.deepEqual(settings.permissions.allow, ['Read', CARONTE_ALLOW[1], 'Edit', CARONTE_ALLOW[0], CARONTE_ALLOW[2]]);
  assert.deepEqual(settings.permissions.ask, ['Write', ...CARONTE_ASK]);
  assert.equal(settings.model, 'm');
  const first = JSON.stringify(settings);
  assert.equal(syncPermissions(settings), settings);
  assert.equal(JSON.stringify(settings), first);
});

test('syncPermissions toglie le 11 allow e le 8 ask obsolete e conserva le regole utente in ordine', () => {
  const settings = { permissions: {
    allow: ['Read', ...OBSOLETE_ALLOW, 'Bash(rtk git status)', 'Edit'],
    ask: ['Bash(rm:*)', ...OBSOLETE_ASK_RTK, 'Write'], deny: ['X'],
  } };
  syncPermissions(settings);
  assert.deepEqual(settings.permissions.allow, ['Read', 'Bash(rtk git status)', 'Edit', ...CARONTE_ALLOW]);
  assert.deepEqual(settings.permissions.ask, ['Bash(rm:*)', 'Write', ...CARONTE_ASK]);
  assert.deepEqual(settings.permissions.deny, ['X']);
});

test('syncPermissions su settings vuoti crea permissions, allow e ask', () => {
  const settings = syncPermissions({});
  assert.deepEqual(settings.permissions.allow, [...CARONTE_ALLOW]);
  assert.deepEqual(settings.permissions.ask, [...CARONTE_ASK]);
  assert.deepEqual(syncPermissions({ permissions: {} }).permissions.allow, [...CARONTE_ALLOW]);
});

test('syncPermissions con ask già presenti non le duplica', () => {
  const settings = { permissions: { ask: ['Bash(rm:*)', CARONTE_ASK[0]] } };
  syncPermissions(settings);
  assert.deepEqual(settings.permissions.ask, ['Bash(rm:*)', ...CARONTE_ASK]);
});

test('liste non array: errore con il nome della chiave', () => {
  assert.throws(() => syncPermissions({ permissions: { allow: 'x' } }), /^Error: permissions\.allow non valido\.$/);
  assert.throws(() => syncPermissions({ permissions: { ask: {} } }), /^Error: permissions\.ask non valido\.$/);
  assert.throws(() => syncPermissions({ permissions: { ask: 1 } }), /permissions\.ask non valido/);
});

test('installazione: regole senza rtk, obsolete tolte, utente in ordine, seconda installazione identica byte per byte', t => {
  const root = temporary(t);
  withUser(root, ['Read', ...OBSOLETE_ALLOW], ['Write', ...OBSOLETE_ASK_RTK]);
  install(root, false, null, true);
  const { allow, ask } = settingsOf(root).permissions;
  assert.equal(allow[0], 'Read');
  assert.equal(ask[0], 'Write');
  assert.ok(present(allow, CARONTE_ALLOW));
  assert.ok(present(ask, CARONTE_ASK));
  assert.ok(absent(allow, all) && absent(ask, all));
  assert.equal(allow.length, new Set(allow).size);
  assert.equal(ask.length, new Set(ask).size);
  const before = textOf(root);
  const again = install(root, false, null, true);
  assert.equal(again.changed.includes(local), false);
  assert.equal(textOf(root), before);
});

test('installazione manuale e aggiornamento automatico danno lo stesso risultato sulle regole', t => {
  const results = [false, true].map(automatic => {
    const root = temporary(t);
    withUser(root, ['Read', ...OBSOLETE_ALLOW], ['Write', ...OBSOLETE_ASK_RTK]);
    install(root, false, null, true, automatic ? { automatic: true } : {});
    const { allow, ask } = settingsOf(root).permissions;
    assert.ok(present(allow, CARONTE_ALLOW) && present(ask, CARONTE_ASK));
    assert.ok(absent(allow, all) && absent(ask, all));
    assert.equal(allow[0], 'Read');
    assert.equal(ask[0], 'Write');
    const before = textOf(root);
    install(root, false, null, true, automatic ? { automatic: true } : {});
    assert.equal(textOf(root), before);
    return { allow, ask };
  });
  assert.deepEqual(results[0], results[1]);
});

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

test('knownHashes raccoglie un hash per ciascun gruppo e ignora i file sconosciuti', () => {
  const groups = ['hashes', 'v2Hashes', 'v21Hashes', 'v232Hashes', 'v24Hashes', 'outputFilterHashes', 'dashboardHashes',
    'v25Hashes', 'v26Hashes', 'coordinatorStopHashes', 'preEccFullHashes', 'ptcDefaultHashes', 'ptcV3Hashes'];
  const previous = Object.fromEntries(groups.map(group => [group, { f: group }]));
  previous.sidebarHashes = { f: ['s1', 's2'] };
  assert.deepEqual(knownHashes(previous, 'f'), [...groups, 's1', 's2']);
  assert.deepEqual(knownHashes(previous, 'altro'), []);
  assert.deepEqual(knownHashes({ hashes: {} }, 'f'), []);
});

const OLD_ASK = [
  'Bash(node *delivery.cjs apply:*)', 'PowerShell(node *delivery.cjs apply:*)',
  'Bash(node *caronte.cjs isolate enable:*)', 'Bash(node *caronte.cjs isolate disable:*)',
  'PowerShell(node *caronte.cjs isolate enable:*)', 'PowerShell(node *caronte.cjs isolate disable:*)',
  'Bash(rtk node *delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply:*)',
];
const newForm = rule => rule.replace(/:\*\)$/, '*)');
const NEW_ASK = OLD_ASK.slice(0, 6).map(newForm);

test('T3 migrazione: manuale e automatica le vecchie spariscono, l’utente resta, le nuove ci sono', t => {
  const modes = [
    root => install(root, false, null, true),
    root => install(root, false, null, true, { automatic: true }),
  ];
  for (const run of modes) {
    const root = temporary(t);
    withUser(root, [], ['MiaRegola', ...OLD_ASK]);
    run(root);
    const ask = settingsOf(root).permissions.ask;
    assert.ok(absent(ask, OLD_ASK));
    assert.equal(ask.filter(rule => rule === 'MiaRegola').length, 1);
    assert.ok(present(ask, NEW_ASK));
    assert.equal(new Set(ask).size, ask.length);
    const before = fs.readFileSync(path.join(root, local), 'utf8');
    run(root);
    assert.equal(fs.readFileSync(path.join(root, local), 'utf8'), before);
  }
});

// ---------------------------------------------------------------- migrazione della registrazione di GateGuard
const GATE_PATH = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const oldGate = () => ({ matcher: '^(Bash|PowerShell)$', hooks: [{ type: 'command', command: 'node', args: [GATE_PATH, '/g/gateguard-fact-force.js', '/bin/rtk'], timeout: 20, onFailure: 'block' }] });
const gateGroups = root => settingsOf(root).hooks.PreToolUse.filter(group => group.hooks.some(h => h.args?.[0] === GATE_PATH));
// Progetto con la registrazione vecchia, env RTK di Caronte e regole obsolete.
function oldProject(t, existing) {
  const root = existing ?? fs.realpathSync.native(temporary(t));
  const file = path.join(root, local);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const env = { CARONTE_RTK_EXECUTABLE: '/bin/rtk', RTK_DB_PATH: path.join(root, '.caronte', '.rtk', 'history.db') };
  fs.writeFileSync(file, JSON.stringify({ env, hooks: { PreToolUse: [oldGate()] }, permissions: { allow: ['Read', ...OBSOLETE_ALLOW], ask: ['Write', ...OBSOLETE_ASK_RTK] } }));
  return root;
}
function expectMigrated(root) {
  const settings = settingsOf(root);
  const groups = gateGroups(root);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].matcher, '^Bash$');
  assert.deepEqual(groups[0].hooks, [{ type: 'command', command: 'node', args: [GATE_PATH, '/g/gateguard-fact-force.js'], timeout: 20, onFailure: 'block' }]);
  assert.equal(settings.env?.CARONTE_RTK_EXECUTABLE, undefined);
  assert.equal(settings.env?.RTK_DB_PATH, undefined);
  assert.equal(settings.permissions.allow[0], 'Read');
  assert.equal(settings.permissions.ask[0], 'Write');
  assert.ok(absent(settings.permissions.allow, all) && absent(settings.permissions.ask, all));
}

test('aggiornamento automatico: registrazione vecchia di GateGuard su ^Bash$ con due argomenti, env RTK tolte, settings utente intatti', t => {
  const root = oldProject(t);
  const userFile = path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json');
  t.after(() => fs.rmSync(userFile, { force: true }));
  fs.writeFileSync(userFile, JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: '/bin/rtk', args: ['hook', 'claude'] }] }] } }));
  const userBefore = fs.readFileSync(userFile);
  install(root, false, null, true, { automatic: true });
  expectMigrated(root);
  assert.deepEqual(fs.readFileSync(userFile), userBefore);
  const before = textOf(root);
  install(root, false, null, true, { automatic: true });
  assert.equal(textOf(root), before);
  assert.deepEqual(fs.readFileSync(userFile), userBefore);
});

test('il vero updateProject porta la registrazione vecchia di GateGuard a ^Bash$ con due argomenti dopo un commit nel kit', t => {
  const { kit, git } = kitRepository(t);
  const project = fs.realpathSync.native(temporary(t));
  const { installFromCheckout, updateProject: update } = require(path.join(kit, 'auto-update.cjs'));
  installFromCheckout(project, false, null, true);
  oldProject(t, project);
  fs.appendFileSync(path.join(kit, '.claude/routing/CONSEGNA.md'), '\nRiga di aggiornamento.\n');
  git('commit', '-qam', 'aggiornamento');
  const result = update(project);
  assert.equal(result.revision, git('rev-parse', 'HEAD'));
  expectMigrated(project);
});
