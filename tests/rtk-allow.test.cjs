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
const { RTK_ALLOW, RTK_ASK, applyRtkPermissions, removeRtkPermissions, rtkConfigured } = require('../rtk-permissions.cjs');
const { install, knownHashes, syncRtkPermissions } = require('../install.cjs');

const GATE = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const local = '.claude/settings.local.json';
const all = [...RTK_ALLOW, ...RTK_ASK];

function temporary(t) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'rtk allow-'));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
const settingsOf = root => JSON.parse(fs.readFileSync(path.join(root, local), 'utf8'));
const hook = executable => ({ matcher: 'Bash', hooks: [{ type: 'command', command: 'node', args: [GATE, '', executable] }] });
const isGate = group => group.hooks.some(h => h.args?.[0] === GATE);
// RTK finto: sostituisce l'hook coordinatore come fa la configurazione reale.
function fakeRtk(executable, error = null) {
  return ({ settings }) => {
    settings.hooks.PreToolUse = settings.hooks.PreToolUse.filter(group => !isGate(group));
    return { entry: hook(executable), executable, error };
  };
}
function present(list, rules) { return rules.every(rule => list.includes(rule)); }
function absent(list, rules) { return rules.every(rule => !list.includes(rule)); }
function withUser(root, allow, ask) {
  const file = path.join(root, local);
  const settings = fs.existsSync(file) ? settingsOf(root) : {};
  settings.permissions = { allow: [...allow, ...(settings.permissions?.allow ?? [])], ask: [...ask, ...(settings.permissions?.ask ?? [])] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings));
}

test('A8 le regole consentite sono 14 uniche, senza apply/check/discard/remove/--ou e senza * fuori da :*', () => {
  assert.equal(RTK_ALLOW.length, 14);
  assert.equal(new Set(RTK_ALLOW).size, 14);
  assert.equal(RTK_ASK.length, 6);
  assert.equal(new Set(RTK_ASK).size, 6);
  for (const rule of RTK_ALLOW) {
    assert.match(rule, /^Bash\(.+:\*\)$/, rule);
    assert.doesNotMatch(rule, /apply|check|discard|remove|--ou/, rule);
    assert.equal(rule.slice(0, -3).includes('*'), false, rule);
  }
  assert.deepEqual(RTK_ALLOW.slice(0, 5), ['git status', 'git log', 'git show', 'git ls-files', 'git diff'].map(c => `Bash(rtk ${c}:*)`));
  assert.deepEqual(RTK_ALLOW.slice(5, 8), ['plan', 'review', 'handoff'].map(c => `Bash(node .claude/routing/delivery.cjs ${c}:*)`));
  assert.deepEqual(RTK_ALLOW.slice(8, 11), ['plan', 'review', 'handoff'].map(c => `Bash(rtk node .claude/routing/delivery.cjs ${c}:*)`));
  assert.deepEqual(RTK_ALLOW.slice(11), ['plan', 'review', 'handoff'].map(c => `Bash(rtk proxy node .claude/routing/delivery.cjs ${c}:*)`));
  assert.deepEqual(RTK_ASK, [
    'Bash(rtk git *--ou*)', 'Bash(git *--ou*)',
    'Bash(rtk node .claude/routing/delivery.cjs apply:*)', 'Bash(rtk node *delivery.cjs apply*)',
    'Bash(rtk proxy node .claude/routing/delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply*)',
  ]);
});

test('A6 unione idempotente: regole utente in ordine, nessun duplicato, seconda applicazione senza cambi', () => {
  const settings = { permissions: { allow: ['Read', RTK_ALLOW[3], 'Edit'], ask: ['Write'] }, model: 'm' };
  applyRtkPermissions(settings);
  assert.deepEqual(settings.permissions.allow.slice(0, 3), ['Read', RTK_ALLOW[3], 'Edit']);
  assert.equal(settings.permissions.allow.length, 3 + 13);
  assert.equal(new Set(settings.permissions.allow).size, settings.permissions.allow.length);
  assert.equal(settings.model, 'm');
  const first = JSON.stringify(settings);
  applyRtkPermissions(settings);
  assert.equal(JSON.stringify(settings), first);
});

test('A8b dopo l’applicazione ask contiene le 6 regole e tutte le preesistenti', () => {
  const settings = { permissions: { ask: ['Bash(rm:*)', RTK_ASK[0]] } };
  applyRtkPermissions(settings);
  assert.deepEqual(settings.permissions.ask.slice(0, 2), ['Bash(rm:*)', RTK_ASK[0]]);
  assert.ok(present(settings.permissions.ask, RTK_ASK));
  assert.equal(settings.permissions.ask.length, 7);
  assert.ok(present(settings.permissions.allow, RTK_ALLOW));
});

test('applicazione su settings vuoti crea permissions, allow e ask', () => {
  const settings = applyRtkPermissions({});
  assert.deepEqual(settings.permissions.allow, [...RTK_ALLOW]);
  assert.deepEqual(settings.permissions.ask, [...RTK_ASK]);
  assert.deepEqual(applyRtkPermissions({ permissions: {} }).permissions.allow, [...RTK_ALLOW]);
});

test('liste non array: errore con il nome della chiave, anche in rimozione', () => {
  assert.throws(() => applyRtkPermissions({ permissions: { allow: 'x' } }), /^Error: permissions\.allow non valido\.$/);
  assert.throws(() => applyRtkPermissions({ permissions: { ask: {} } }), /^Error: permissions\.ask non valido\.$/);
  assert.throws(() => removeRtkPermissions({ permissions: { allow: 'x' } }), /permissions\.allow non valido/);
  assert.throws(() => removeRtkPermissions({ permissions: { ask: 1 } }), /permissions\.ask non valido/);
});

test('A7 rimozione delle sole regole esatte, senza creare chiavi', () => {
  const settings = { permissions: { allow: ['Read', ...RTK_ALLOW, 'Bash(rtk git status)'], ask: [...RTK_ASK, 'Write'], deny: ['X'] } };
  removeRtkPermissions(settings);
  assert.deepEqual(settings.permissions.allow, ['Read', 'Bash(rtk git status)']);
  assert.deepEqual(settings.permissions.ask, ['Write']);
  assert.deepEqual(settings.permissions.deny, ['X']);
  for (const empty of [{}, { permissions: {} }, { permissions: { allow: [] } }, { model: 'm' }]) {
    const copy = JSON.parse(JSON.stringify(empty));
    removeRtkPermissions(copy);
    assert.deepEqual(copy, empty);
  }
  const onlyAsk = { permissions: { ask: [RTK_ASK[0]] } };
  removeRtkPermissions(onlyAsk);
  assert.deepEqual(onlyAsk, { permissions: { ask: [] } });
});

test('rtkConfigured richiede hook coordinatore e env coerente con args[2]', () => {
  const ok = { hooks: { PreToolUse: [{ matcher: 'Read', hooks: [] }, hook('/bin/rtk')] }, env: { CARONTE_RTK_EXECUTABLE: '/bin/rtk' } };
  assert.equal(rtkConfigured(ok), true);
  assert.equal(rtkConfigured({ ...ok, env: { CARONTE_RTK_EXECUTABLE: '/altro/rtk' } }), false);
  assert.equal(rtkConfigured({ ...ok, env: {} }), false);
  assert.equal(rtkConfigured({ hooks: ok.hooks }), false);
  assert.equal(rtkConfigured({ hooks: { PreToolUse: [hook('')] }, env: { CARONTE_RTK_EXECUTABLE: '' } }), false);
  const noPath = hook('/bin/rtk'); noPath.hooks[0].args = [GATE, ''];
  assert.equal(rtkConfigured({ hooks: { PreToolUse: [noPath] }, env: { CARONTE_RTK_EXECUTABLE: '/bin/rtk' } }), false);
  const other = hook('/bin/rtk'); other.hooks[0].args[0] = '/altro/gateguard-rtk.cjs';
  assert.equal(rtkConfigured({ hooks: { PreToolUse: [other] }, env: ok.env }), false);
  const valid = hook('/bin/rtk'), env = ok.env;
  for (const odd of [{ matcher: 'x', hooks: [null] }, { matcher: 'x', hooks: [{ type: 'command', command: 'x' }] }]) {
    assert.equal(rtkConfigured({ hooks: { PreToolUse: [odd, valid] }, env }), true);
    assert.equal(rtkConfigured({ hooks: { PreToolUse: [odd] }, env }), false);
  }
  for (const bad of [{}, { hooks: {} }, { hooks: { PreToolUse: 'x' } }, { hooks: { PreToolUse: [null, {}] }, env: ok.env }, undefined, null]) {
    assert.equal(rtkConfigured(bad), false);
  }
});

test('A9a installazione con RTK funzionante: 20 regole, seconda installazione senza modifiche a settings.local.json', t => {
  const root = temporary(t);
  withUser(root, ['Read'], ['Write']);
  install(root, false, fakeRtk('/bin/rtk'), true);
  const settings = settingsOf(root);
  assert.equal(settings.env.CARONTE_RTK_EXECUTABLE, '/bin/rtk');
  assert.equal(settings.permissions.allow[0], 'Read');
  assert.equal(settings.permissions.ask[0], 'Write');
  assert.ok(present(settings.permissions.allow, RTK_ALLOW));
  assert.ok(present(settings.permissions.ask, RTK_ASK));
  const again = install(root, false, fakeRtk('/bin/rtk'), true);
  assert.equal(again.changed.includes(local), false);
  assert.deepEqual(settingsOf(root), settings);
});

test('A9b aggiornamento automatico senza configureRtk su progetto con RTK: le 20 regole restano', t => {
  const root = temporary(t);
  install(root, false, fakeRtk('/bin/rtk'), true);
  const before = settingsOf(root);
  const result = install(root, false, null, true, { automatic: true });
  assert.equal(result.changed.includes(local), false);
  const settings = settingsOf(root);
  assert.equal(settings.env.CARONTE_RTK_EXECUTABLE, '/bin/rtk');
  assert.ok(present(settings.permissions.allow, RTK_ALLOW));
  assert.ok(present(settings.permissions.ask, RTK_ASK));
  assert.deepEqual(settings.permissions, before.permissions);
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

test('A9b il vero updateProject aggiorna i file e conserva le 20 regole di un progetto con RTK', t => {
  const { kit, git } = kitRepository(t);
  const project = temporary(t);
  const { installFromCheckout, updateProject: update } = require(path.join(kit, 'auto-update.cjs'));
  installFromCheckout(project, false, fakeRtk('/bin/rtk'), true);
  assert.ok(present(settingsOf(project).permissions.allow, RTK_ALLOW));
  const rel = '.claude/routing/CONSEGNA.md';
  fs.appendFileSync(path.join(kit, rel), '\nRiga di aggiornamento.\n');
  git('commit', '-qam', 'aggiornamento');
  const result = update(project);
  assert.match(result.revision, /^[0-9a-f]{40}$/);
  assert.equal(result.revision, git('rev-parse', 'HEAD'));
  assert.match(fs.readFileSync(path.join(project, rel), 'utf8'), /Riga di aggiornamento\./);
  const after = settingsOf(project);
  assert.ok(present(after.permissions.allow, RTK_ALLOW));
  assert.ok(present(after.permissions.ask, RTK_ASK));
  assert.equal(after.env.CARONTE_RTK_EXECUTABLE, '/bin/rtk');
});

test('A9c aggiornamento automatico senza hook coordinatore o con env diversa: regole rimosse, utente conservato', t => {
  for (const mutate of [
    s => { s.hooks.PreToolUse = s.hooks.PreToolUse.filter(group => !isGate(group)); },
    s => { s.env.CARONTE_RTK_EXECUTABLE = '/altro/rtk'; },
    s => { delete s.env.CARONTE_RTK_EXECUTABLE; },
  ]) {
    const root = temporary(t);
    withUser(root, ['Read'], ['Write']);
    install(root, false, fakeRtk('/bin/rtk'), true);
    const settings = settingsOf(root);
    mutate(settings);
    fs.writeFileSync(path.join(root, local), JSON.stringify(settings));
    install(root, false, null, true, { automatic: true });
    const after = settingsOf(root).permissions;
    assert.ok(absent(after.allow, all) && absent(after.ask, all));
    assert.equal(after.allow[0], 'Read');
    assert.equal(after.ask[0], 'Write');
  }
});

test('A9d RTK in errore o senza eseguibile: regole rimosse, utente conservato', t => {
  for (const failing of [fakeRtk('/bin/rtk', 'installazione fallita'), fakeRtk('', null), fakeRtk(undefined, null)]) {
    const root = temporary(t);
    withUser(root, ['Read'], ['Write']);
    install(root, false, fakeRtk('/bin/rtk'), true);
    assert.ok(present(settingsOf(root).permissions.allow, RTK_ALLOW));
    install(root, false, failing, true);
    const after = settingsOf(root).permissions;
    assert.ok(absent(after.allow, all) && absent(after.ask, all));
    assert.equal(after.allow[0], 'Read');
    assert.equal(after.ask[0], 'Write');
  }
});

test('installazione manuale senza RTK non tocca le regole di permesso', t => {
  const root = temporary(t);
  install(root, false, null, true);
  const settings = settingsOf(root);
  assert.equal(absent(settings.permissions.allow ?? [], all), true);
  const withRules = { ...settings, permissions: { ...settings.permissions, allow: ['Read', RTK_ALLOW[0]] } };
  fs.writeFileSync(path.join(root, local), JSON.stringify(withRules));
  install(root, false, null, true);
  const allow = settingsOf(root).permissions.allow;
  assert.deepEqual(allow.filter(rule => rule === 'Read' || all.includes(rule)), ['Read', RTK_ALLOW[0]]);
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

test('syncRtkPermissions: manuale senza RTK non tocca nulla, RTK funzionante applica, in errore rimuove', () => {
  const manual = { permissions: { allow: [RTK_ALLOW[0]] } };
  syncRtkPermissions(manual, { configureRtk: null, status: undefined, automatic: false });
  assert.deepEqual(manual, { permissions: { allow: [RTK_ALLOW[0]] } });
  const settings = {};
  syncRtkPermissions(settings, { configureRtk: () => {}, status: { executable: '/x' }, automatic: false });
  assert.ok(present(settings.permissions.allow, RTK_ALLOW));
  syncRtkPermissions(settings, { configureRtk: () => {}, status: { executable: '/x', error: 'e' }, automatic: false });
  assert.deepEqual(settings.permissions.allow, []);
});

const OLD_ASK = [
  'Bash(node *delivery.cjs apply:*)', 'PowerShell(node *delivery.cjs apply:*)',
  'Bash(node *caronte.cjs isolate enable:*)', 'Bash(node *caronte.cjs isolate disable:*)',
  'PowerShell(node *caronte.cjs isolate enable:*)', 'PowerShell(node *caronte.cjs isolate disable:*)',
  'Bash(rtk node *delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply:*)',
];
const newForm = rule => rule.replace(/:\*\)$/, '*)');
const NEW_ASK = OLD_ASK.slice(0, 6).map(newForm);

test('T3 migrazione: con RTK, senza RTK e automatica le vecchie spariscono, l’utente resta, le nuove ci sono', t => {
  const modes = [
    root => install(root, false, fakeRtk('/bin/rtk'), true),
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
