const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Isola il test dall'installazione Caronte dello sviluppatore.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk allow config-'));
process.env.CLAUDE_CONFIG_DIR = CONFIG_DIR;
test.after(() => fs.rmSync(CONFIG_DIR, { recursive: true, force: true }));
const { CARONTE_ALLOW, CARONTE_ASK, OBSOLETE_ALLOW, syncPermissions } = require('../rtk-permissions.cjs');
const { install, knownHashes } = require('../install.cjs');

const { tempDir: temporary } = require('./helpers/formal-lab.cjs');
const { local, OBSOLETE_ASK_RTK, all, settingsOf, textOf, present, absent, withUser, oldProject, expectMigrated } = require('./helpers/rtk-project.cjs');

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


test('aggiornamento automatico: registrazione vecchia di GateGuard su ^Bash$ con due argomenti, env RTK tolte, settings utente intatti', t => {
  const root = oldProject(t);
  const userFile = path.join(CONFIG_DIR, 'settings.json');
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

