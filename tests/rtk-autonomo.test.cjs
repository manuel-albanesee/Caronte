const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const setup = require('../rtk-setup.cjs');
const permissions = require('../rtk-permissions.cjs');
const { gateGuardStatus, startupMessage } = require('../.claude/hooks/sync-dependencies.cjs');
const gateRtk = require('../.claude/hooks/gateguard-rtk.cjs');

const HOOK = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const HOOK_A = 'R=$(command -v rtk 2>/dev/null || echo "$HOME/.headroom/bin/rtk"); if "$R" hook --help >/dev/null 2>&1; then exec "$R" hook claude; fi; exit 0';

const { tempDir: temporary } = require('./helpers/formal-lab.cjs');
const cmd = (command, extra = {}) => ({ type: 'command', command, ...extra });
const group = (matcher, ...hooks) => (matcher === undefined ? { hooks } : { matcher, hooks });
const withGroups = (...groups) => ({ hooks: { PreToolUse: groups } });
function writeJson(file, value, bom = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, (bom ? '\uFEFF' : '') + JSON.stringify(value, null, 2));
}
const plainWrite = (file, text) => fs.writeFileSync(file, text);

test('isPureRtkHook: forme pure', () => {
  const pure = ['rtk hook claude', '"C:/Users/Someone/App Data/rtk.exe" hook claude', 'C:\\Users\\x\\rtk.exe hook claude',
    '~/.claude/hooks/rtk-rewrite.sh', 'bash "/home/a b/.claude/hooks/rtk-rewrite.sh"', HOOK_A,
    HOOK_A.replace('$HOME', '/home/altro')];
  for (const command of pure) assert.equal(setup.isPureRtkHook(cmd(command)), true, command);
  assert.equal(setup.isPureRtkHook(cmd('rtk', { args: ['hook', 'claude'], timeout: 5 })), true);
  assert.equal(setup.isPureRtkHook(cmd('/usr/bin/rtk.exe', { args: ['hook', 'claude'] })), true);
});

test('isPureRtkHook: combinati e altro non sono puri', () => {
  const notPure = ['log.sh && rtk hook claude', 'rtk hook claude; echo x', 'log.sh rtk hook claude', 'echo ciao', 'rtk hook claude | tee x'];
  for (const command of notPure) assert.equal(setup.isPureRtkHook(cmd(command)), false, command);
  assert.equal(setup.isPureRtkHook(cmd('rtk', { args: ['hook', 'claude', 'x'] })), false);
  assert.equal(setup.isPureRtkHook({ type: 'http', command: 'rtk hook claude' }), false);
  assert.equal(setup.isPureRtkHook(undefined), false);
});

test('retireRtkHooks: toglie i puri e i gruppi vuoti, segnala i combinati', () => {
  const settings = withGroups(
    group('Bash', cmd('rtk hook claude')),
    group(undefined, cmd('rtk hook claude'), cmd('echo utente')),
    group('Bash', cmd('log.sh && rtk hook claude')),
    group('Write', cmd('rtk hook claude')),
    group('[', cmd('rtk hook claude')));
  const report = {};
  assert.equal(setup.retireRtkHooks(settings, 'f.json', report), 2);
  assert.deepEqual(settings.hooks.PreToolUse, [
    group(undefined, cmd('echo utente')),
    group('Bash', cmd('log.sh && rtk hook claude')),
    group('Write', cmd('rtk hook claude')),
    group('[', cmd('rtk hook claude')),
  ]);
  assert.deepEqual(report, { removed: ['f.json'], manual: ['f.json'] });
});

test('retireRtkHooks: senza hook o con PreToolUse non lista non cambia nulla', () => {
  const report = {};
  for (const settings of [{}, { hooks: {} }, { hooks: { PreToolUse: 'x' } }]) {
    assert.equal(setup.retireRtkHooks(settings, 'f', report), 0);
  }
  assert.deepEqual(report, {});
  const solo = withGroups(group('Bash', cmd('echo ciao')));
  assert.equal(setup.retireRtkHooks(solo, 'f', report), 0);
  assert.deepEqual(solo, withGroups(group('Bash', cmd('echo ciao'))));
  assert.deepEqual(report, {});
});

const oldGate = (...extra) => cmd('node', { args: [HOOK, '/g/gateguard-fact-force.js', ...extra], timeout: 20, onFailure: 'block' });

test('migrateGateHook: vecchia registrazione passa a Bash con due argomenti', () => {
  const settings = withGroups(group('Read', cmd('a')), group('^(Bash|PowerShell)$', oldGate('/x/rtk')), group('Write', cmd('b')));
  assert.equal(setup.migrateGateHook(settings), 1);
  assert.deepEqual(settings.hooks.PreToolUse, [
    group('Read', cmd('a')),
    group('^Bash$', oldGate()),
    group('Write', cmd('b')),
  ]);
});

test('migrateGateHook: tre argomenti con matcher Bash, nuova forma intatta, gate vuoto rimosso', () => {
  const three = withGroups(group('^Bash$', oldGate('/x/rtk')));
  assert.equal(setup.migrateGateHook(three), 1);
  assert.deepEqual(three.hooks.PreToolUse, [group('^Bash$', oldGate())]);
  const current = withGroups(group('^Bash$', oldGate()));
  assert.equal(setup.migrateGateHook(current), 0);
  assert.deepEqual(current, withGroups(group('^Bash$', oldGate())));
  const empty = withGroups(group('^(Bash|PowerShell)$', cmd('node', { args: [HOOK, '', '/x/rtk'] })));
  assert.equal(setup.migrateGateHook(empty), 1);
  assert.deepEqual(empty.hooks.PreToolUse, []);
  assert.equal(setup.migrateGateHook({}), 0);
});

test('migrateGateHook: altri hook nello stesso gruppo restano con il loro matcher', () => {
  const settings = withGroups(group('^(Bash|PowerShell)$', cmd('altro'), oldGate('/x/rtk')));
  assert.equal(setup.migrateGateHook(settings), 1);
  assert.deepEqual(settings.hooks.PreToolUse, [group('^(Bash|PowerShell)$', cmd('altro')), group('^Bash$', oldGate())]);
});

test('retireRtk: hook, registrazione e variabili env sotto .caronte/.rtk', () => {
  const base = path.join('/proj', '.caronte', '.rtk');
  const settings = {
    ...withGroups(group('Bash', cmd('rtk hook claude')), group('^(Bash|PowerShell)$', oldGate('/x/rtk'))),
    env: {
      CARONTE_RTK_PATH: '/x/rtk', CARONTE_RTK_EXECUTABLE: '1', RTK_CONFIG_DIR: path.join(base, 'cfg'),
      RTK_DB_PATH: path.join(base, 'db'), RTK_RECALL_DB: '/utente/recall', RTK_TEE_DIR: '/proj/.caronte/.rtkx/t',
      RTK_AUDIT_DIR: path.join(base, 'audit'), ALTRA: 'x',
    },
  };
  const report = {};
  assert.equal(setup.retireRtk('/proj', settings, report), settings);
  assert.deepEqual(settings.hooks.PreToolUse, [group('^Bash$', oldGate())]);
  assert.deepEqual(settings.env, { RTK_RECALL_DB: '/utente/recall', RTK_TEE_DIR: '/proj/.caronte/.rtkx/t', ALTRA: 'x' });
  assert.deepEqual(report, { removed: ['.claude/settings.local.json'] });
});

test('retireRtk: env vuoto sparisce, env non oggetto resta', () => {
  const only = { env: { CARONTE_RTK_PATH: 'x' } };
  setup.retireRtk('/proj', only, {});
  assert.deepEqual(only, {});
  const odd = { env: 'x' };
  setup.retireRtk('/proj', odd, {});
  assert.deepEqual(odd, { env: 'x' });
});

function userHome(t, settings, bom) {
  const home = temporary(t);
  const file = path.join(home, '.claude', 'settings.json');
  if (settings !== undefined) writeJson(file, settings, bom);
  return { home, file, env: {} };
}
const READY = { runtime: 'present' };

test('c1: hook utente puro con Headroom presente: rimosso con backup, altri hook intatti', t => {
  const { home, env, file } = userHome(t, withGroups(group('Bash', cmd(HOOK_A)), group('Bash', cmd('echo utente'))), true);
  const calls = [];
  const result = setup.retireUserRtkHooks({ dry: false, headroom: READY, env, home, write(...args) { calls.push(args); plainWrite(...args); } });
  assert.equal(result.status, 'rimosso');
  assert.equal(result.hooks, 1);
  assert.equal(result.file, file);
  assert.match(result.backup, /\.caronte-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.bak$/);
  assert.equal(result.backup.startsWith(file + '.caronte-'), true);
  assert.equal(JSON.parse(fs.readFileSync(result.backup, 'utf8').replace(/^\uFEFF/, '')).hooks.PreToolUse.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], file);
  assert.equal(calls[0][2], fs.statSync(file).mode & 0o777);
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(text.startsWith('\uFEFF'), true);
  assert.equal(text.endsWith('}\n'), true);
  assert.deepEqual(JSON.parse(text.slice(1)), withGroups(group('Bash', cmd('echo utente'))));
  assert.equal(text, '\uFEFF' + JSON.stringify(withGroups(group('Bash', cmd('echo utente'))), null, 2) + '\n');
  assert.equal(result.manual, undefined);
});

test('c1: file utente symlink: scrive il bersaglio e conserva il link', t => {
  const { home, env, file } = userHome(t, undefined);
  const target = path.join(home, 'dotfiles', 'settings.json');
  writeJson(target, withGroups(group('Bash', cmd('rtk hook claude'))));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.symlinkSync(target, file);
  const calls = [];
  const result = setup.retireUserRtkHooks({ dry: false, headroom: { runtime: 'installed' }, env, home, write(f, ...rest) { calls.push(f); plainWrite(f, ...rest); } });
  assert.equal(result.status, 'rimosso');
  assert.deepEqual(calls, [target]);
  assert.equal(fs.lstatSync(file).isSymbolicLink(), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), withGroups());
});

test('c2: dry-run non scrive nulla', t => {
  const { home, env, file } = userHome(t, withGroups(group('Bash', cmd('rtk hook claude'))));
  const before = fs.readFileSync(file, 'utf8');
  const result = setup.retireUserRtkHooks({ dry: true, headroom: READY, env, home, write() { throw Error('no'); } });
  assert.deepEqual(result, { file, status: 'da rimuovere', hooks: 1 });
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['settings.json']);
});

test('c3: hook combinato intatto e segnalato, anche con uno puro rimosso', t => {
  const combined = group('Bash', cmd('log.sh && rtk hook claude'));
  const { home, env, file } = userHome(t, withGroups(combined, group('Bash', cmd('rtk hook claude'))));
  const result = setup.retireUserRtkHooks({ dry: false, headroom: READY, env, home, write: plainWrite });
  assert.equal(result.status, 'rimosso');
  assert.equal(result.manual, true);
  assert.equal(result.note, 'Hook RTK combinati con altri comandi: toglili a mano.');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), withGroups(combined));
});

test('c3: solo combinato: nessun hook da togliere, segnalato', t => {
  const { home, env, file } = userHome(t, withGroups(group('Bash', cmd('rtk hook claude; echo x'))));
  const result = setup.retireUserRtkHooks({ dry: false, headroom: READY, env, home, write() { throw Error('no'); } });
  assert.deepEqual(result, { file, status: 'nessun hook', manual: true, note: 'Hook RTK combinati con altri comandi: toglili a mano.' });
});

test('c4: Headroom non disponibile: hook utente intatto', t => {
  const { home, env, file } = userHome(t, withGroups(group('Bash', cmd('rtk hook claude'))));
  const before = fs.readFileSync(file, 'utf8');
  const note = 'Headroom non disponibile: l’hook RTK autonomo resta finché Headroom non è installato.';
  for (const headroom of [undefined, { runtime: 'missing' }, { runtime: 'present', error: 'rotto' }]) {
    const result = setup.retireUserRtkHooks({ dry: false, headroom, env, home, write() { throw Error('no'); } });
    assert.deepEqual(result, { file, status: 'mantenuto', hooks: 1, note });
  }
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('retireUserRtkHooks: nessun file, nessun hook, illeggibile', t => {
  const none = userHome(t, undefined);
  assert.deepEqual(setup.retireUserRtkHooks({ dry: false, headroom: READY, env: none.env, home: none.home, write: plainWrite }),
    { file: none.file, status: 'nessun hook' });
  const clean = userHome(t, withGroups(group('Bash', cmd('echo x'))));
  assert.deepEqual(setup.retireUserRtkHooks({ dry: false, headroom: READY, env: clean.env, home: clean.home, write: plainWrite }),
    { file: clean.file, status: 'nessun hook' });
  const note = 'Settings utente illeggibili: non modificati. Togli a mano gli hook RTK autonomi.';
  for (const body of ['{rotto', '[]', 'null']) {
    const bad = userHome(t, undefined);
    fs.mkdirSync(path.dirname(bad.file), { recursive: true });
    fs.writeFileSync(bad.file, body);
    assert.deepEqual(setup.retireUserRtkHooks({ dry: false, headroom: READY, env: bad.env, home: bad.home, write: plainWrite }),
      { file: bad.file, status: 'illeggibile', note });
    assert.equal(fs.readFileSync(bad.file, 'utf8'), body);
  }
});

test('retireUserRtkHooks: CLAUDE_CONFIG_DIR vince su home', t => {
  const home = temporary(t);
  const dir = temporary(t);
  writeJson(path.join(dir, 'settings.json'), withGroups(group('Bash', cmd('rtk hook claude'))));
  const result = setup.retireUserRtkHooks({ dry: true, headroom: READY, env: { CLAUDE_CONFIG_DIR: dir }, home, write: plainWrite });
  assert.deepEqual(result, { file: path.join(dir, 'settings.json'), status: 'da rimuovere', hooks: 1 });
});

// prepareGateGuard
function gateFixture(t) {
  const dir = temporary(t);
  const gate = path.join(dir, 'gateguard-fact-force.js');
  fs.writeFileSync(gate, '');
  const bundled = path.join(dir, 'bundled', 'gateguard-fact-force.js');
  return { dir, gate, bundled };
}
const entryFor = gate => ({ matcher: '^Bash$', hooks: [{ type: 'command', command: 'node', args: [HOOK, gate], timeout: 20, onFailure: 'block' }] });

test('prepareGateGuard: configurato, pianificato e riusato', t => {
  const { gate, bundled } = gateFixture(t);
  const settings = withGroups(group('^(Bash|PowerShell)$', oldGate('/x/rtk')), group('Read', cmd('a')));
  const result = setup.prepareGateGuard({ dry: false, settings, gateGuard: gate, bundledGateGuard: bundled, env: {} });
  assert.deepEqual(result, { hook: 'configured', path: gate, entry: entryFor(gate) });
  assert.deepEqual(settings.hooks.PreToolUse, [group('Read', cmd('a'))]);
  const planned = setup.prepareGateGuard({ dry: true, settings: withGroups(), gateGuard: gate, bundledGateGuard: bundled, env: {} });
  assert.equal(planned.hook, 'planned');
  const same = withGroups(entryFor(gate));
  const reused = setup.prepareGateGuard({ dry: false, settings: same, gateGuard: gate, bundledGateGuard: bundled, env: {} });
  assert.deepEqual(reused, { hook: 'reused', path: gate });
  assert.deepEqual(same, withGroups(entryFor(gate)));
});

test('prepareGateGuard: scelta del file GateGuard', t => {
  const { dir, gate, bundled } = gateFixture(t);
  const envGate = path.join(dir, 'env', 'gateguard-fact-force.js');
  fs.mkdirSync(path.dirname(envGate));
  fs.writeFileSync(envGate, '');
  const fromEnv = setup.prepareGateGuard({ dry: true, settings: withGroups(), bundledGateGuard: bundled, env: { CARONTE_ECC_GATEGUARD: envGate } });
  assert.equal(fromEnv.path, envGate);
  const saved = withGroups(group('Bash', cmd('node', { args: [HOOK, gate] })));
  assert.equal(setup.prepareGateGuard({ dry: true, settings: saved, bundledGateGuard: bundled, env: {} }).path, gate);
  const old = withGroups(group('Bash', cmd('node', { args: [HOOK, 'C:\\vecchio\\.claude\\skills\\ecc\\scripts\\hooks\\gateguard-fact-force.js'] })));
  assert.equal(setup.prepareGateGuard({ dry: true, settings: old, bundledGateGuard: gate, env: {} }).path, gate);
  assert.equal(setup.prepareGateGuard({ dry: true, settings: withGroups(), bundledGateGuard: bundled, env: {} }).path, bundled);
  const link = path.join(dir, 'link', 'gateguard-fact-force.js');
  fs.mkdirSync(path.dirname(link));
  fs.symlinkSync(gate, link);
  assert.equal(setup.prepareGateGuard({ dry: true, settings: withGroups(), gateGuard: link, bundledGateGuard: bundled, env: {} }).path, gate);
});

test('prepareGateGuard: errori sul file indicato', t => {
  const { dir, gate, bundled } = gateFixture(t);
  const message = 'Indica il file ECC scripts/hooks/gateguard-fact-force.js.';
  const other = path.join(dir, 'altro.js');
  fs.writeFileSync(other, '');
  for (const bad of [other, path.join(dir, 'manca', 'gateguard-fact-force.js'), dir]) {
    assert.throws(() => setup.prepareGateGuard({ dry: true, settings: withGroups(), gateGuard: bad, bundledGateGuard: bundled, env: {} }),
      { message });
  }
  assert.equal(setup.prepareGateGuard({ dry: true, settings: withGroups(), gateGuard: gate, bundledGateGuard: bundled, env: {} }).hook, 'planned');
});

test('prepareGateGuard: senza GateGuard toglie la registrazione', () => {
  const settings = withGroups(group('Bash', cmd('node', { args: [HOOK, ''] })), group('Read', cmd('a')));
  const result = setup.prepareGateGuard({ dry: false, settings, env: {} });
  assert.deepEqual(result, { hook: 'non configurato' });
  assert.deepEqual(settings.hooks.PreToolUse, [group('Read', cmd('a'))]);
  assert.deepEqual(setup.prepareGateGuard({ dry: false, settings: {}, env: {} }), { hook: 'non configurato' });
});

test('c5: vecchia registrazione migrata, GateGuard ancora su Bash', t => {
  const { gate, bundled } = gateFixture(t);
  const settings = withGroups(group('^(Bash|PowerShell)$', oldGate('/x/rtk')));
  settings.hooks.PreToolUse[0].hooks[0].args[1] = gate;
  setup.migrateGateHook(settings);
  assert.deepEqual(settings.hooks.PreToolUse, [entryFor(gate)]);
  const result = setup.prepareGateGuard({ dry: false, settings, bundledGateGuard: bundled, env: {} });
  assert.equal(result.hook, 'reused');
});

// Permessi
test('costanti dei permessi', () => {
  assert.deepEqual([...permissions.CARONTE_ALLOW], [
    'Bash(node .claude/routing/delivery.cjs plan:*)', 'Bash(node .claude/routing/delivery.cjs review:*)', 'Bash(node .claude/routing/delivery.cjs handoff:*)']);
  assert.deepEqual([...permissions.CARONTE_ASK], [
    'Bash(rtk git *--ou*)', 'Bash(git *--ou*)', 'Bash(rtk node .claude/routing/delivery.cjs apply:*)', 'Bash(rtk node *delivery.cjs apply*)',
    'Bash(rtk proxy node .claude/routing/delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply*)']);
  assert.deepEqual([...permissions.OBSOLETE_ALLOW], [
    'Bash(rtk git status:*)', 'Bash(rtk git log:*)', 'Bash(rtk git show:*)', 'Bash(rtk git ls-files:*)', 'Bash(rtk git diff:*)',
    'Bash(rtk node .claude/routing/delivery.cjs plan:*)', 'Bash(rtk node .claude/routing/delivery.cjs review:*)', 'Bash(rtk node .claude/routing/delivery.cjs handoff:*)',
    'Bash(rtk proxy node .claude/routing/delivery.cjs plan:*)', 'Bash(rtk proxy node .claude/routing/delivery.cjs review:*)', 'Bash(rtk proxy node .claude/routing/delivery.cjs handoff:*)']);
  assert.deepEqual([...permissions.OBSOLETE_ASK], [
    'Bash(node *delivery.cjs apply:*)', 'PowerShell(node *delivery.cjs apply:*)', 'Bash(node *caronte.cjs isolate enable:*)',
    'Bash(node *caronte.cjs isolate disable:*)', 'PowerShell(node *caronte.cjs isolate enable:*)', 'PowerShell(node *caronte.cjs isolate disable:*)',
    'Bash(rtk node *delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply:*)']);
});

test('syncPermissions: sostituisce le regole obsolete e conserva quelle dell’utente', () => {
  const settings = { permissions: { allow: ['Bash(ls:*)', ...permissions.OBSOLETE_ALLOW, 'Bash(node .claude/routing/delivery.cjs plan:*)'], ask: ['Bash(x)', ...permissions.OBSOLETE_ASK, 'Bash(git *--ou*)'], deny: ['Bash(rm:*)'] }, altro: 1 };
  assert.equal(permissions.syncPermissions(settings), settings);
  assert.deepEqual(settings.permissions.allow, ['Bash(ls:*)', ...permissions.CARONTE_ALLOW]);
  assert.deepEqual(settings.permissions.ask, ['Bash(x)', 'Bash(git *--ou*)', ...permissions.CARONTE_ASK.filter(rule => rule !== 'Bash(git *--ou*)')]);
  assert.deepEqual(settings.permissions.deny, ['Bash(rm:*)']);
  assert.equal(settings.altro, 1);
  const again = JSON.stringify(settings);
  permissions.syncPermissions(settings);
  assert.equal(JSON.stringify(settings), again);
});

test('syncPermissions: crea le liste mancanti e rifiuta quelle non valide', () => {
  const settings = permissions.syncPermissions({});
  assert.deepEqual(settings.permissions.allow, [...permissions.CARONTE_ALLOW]);
  assert.deepEqual(settings.permissions.ask, [...permissions.CARONTE_ASK]);
  assert.throws(() => permissions.syncPermissions({ permissions: { allow: 'x' } }), { message: 'permissions.allow non valido.' });
  assert.throws(() => permissions.syncPermissions({ permissions: { allow: [], ask: {} } }), { message: 'permissions.ask non valido.' });
});

test('syncPermissions: toglie le 8 regole ask obsolete, idempotente', () => {
  assert.equal(permissions.OBSOLETE_ASK.length, 8);
  const settings = { permissions: { ask: ['Bash(x)', ...permissions.OBSOLETE_ASK] } };
  permissions.syncPermissions(settings);
  assert.deepEqual(settings.permissions.ask, ['Bash(x)', ...permissions.CARONTE_ASK]);
  for (const rule of permissions.OBSOLETE_ASK) assert.equal(settings.permissions.ask.includes(rule), false, rule);
  const again = JSON.stringify(settings);
  permissions.syncPermissions(settings);
  assert.equal(JSON.stringify(settings), again);
  assert.throws(() => permissions.syncPermissions({ permissions: { ask: 'x' } }), { message: 'permissions.ask non valido.' });
});

test('T4: nessuna regola ask unisce un * interno al suffisso :*', () => {
  const example = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.routing.example.json'), 'utf8'));
  const rules = [...(example.permissions?.ask || []), ...permissions.CARONTE_ASK, ...permissions.CARONTE_ALLOW];
  for (const rule of rules) assert.equal(rule.endsWith(':*)') && rule.slice(0, -3).includes('*'), false, rule);
});

// gateGuardStatus
function statusFixture(t, local, user) {
  const dir = temporary(t);
  const home = temporary(t);
  if (local !== undefined) writeJson(path.join(dir, '.claude', 'settings.local.json'), local);
  if (user !== undefined) writeJson(path.join(home, 'settings.json'), user);
  return { dir, env: { CLAUDE_CONFIG_DIR: home } };
}
const gateHookGroup = gate => group('^Bash$', cmd('node', { args: [HOOK, gate] }));

test('gateGuardStatus: tutti gli stati', t => {
  const { gate } = gateFixture(t);
  let f = statusFixture(t, {}, {});
  assert.equal(gateGuardStatus(f.dir, f.env), 'non configurato');
  f = statusFixture(t, withGroups(gateHookGroup(path.join(gate, '..', 'altro.js'))));
  assert.equal(gateGuardStatus(f.dir, f.env), 'non configurato');
  f = statusFixture(t, withGroups(gateHookGroup(path.join(os.tmpdir(), 'manca-xyz', 'gateguard-fact-force.js'))));
  assert.equal(gateGuardStatus(f.dir, f.env), 'indeterminato: modulo non trovato');
  f = statusFixture(t, withGroups(gateHookGroup(gate)));
  assert.equal(gateGuardStatus(f.dir, f.env), 'configurato');
  assert.equal(gateGuardStatus(f.dir, { ...f.env, GATEGUARD_DISABLED: '1' }), 'disattivato nell’ambiente');
  assert.equal(gateGuardStatus(f.dir, { ...f.env, ECC_GATEGUARD: 'off' }), 'disattivato nell’ambiente');
  f = statusFixture(t, { hooks: { PreToolUse: 'x' } });
  assert.equal(gateGuardStatus(f.dir, f.env), 'indeterminato: hook PreToolUse non valido');
  f = statusFixture(t, undefined, undefined);
  fs.mkdirSync(path.join(f.dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(f.dir, '.claude', 'settings.local.json'), '{rotto');
  assert.equal(gateGuardStatus(f.dir, f.env), 'indeterminato: settings non leggibili');
});

test('gateGuardStatus: suffisso se resta un hook RTK autonomo', t => {
  const { gate } = gateFixture(t);
  const suffix = '; hook RTK autonomo presente: esegui caronte update o caronte install-project per toglierlo';
  let f = statusFixture(t, withGroups(gateHookGroup(gate)), withGroups(group('Bash', cmd('rtk hook claude'))));
  assert.equal(gateGuardStatus(f.dir, f.env), 'configurato' + suffix);
  f = statusFixture(t, withGroups(gateHookGroup(gate)), withGroups(group('Write', cmd('rtk hook claude')), group('[', cmd('rtk hook claude'))));
  assert.equal(gateGuardStatus(f.dir, f.env), 'configurato');
  f = statusFixture(t, withGroups(gateHookGroup(gate)), withGroups(group(undefined, cmd('rtk hook claude'))));
  assert.equal(gateGuardStatus(f.dir, { ...f.env, ECC_GATEGUARD: 'disabled' }), 'disattivato nell’ambiente' + suffix);
});

// run del hook
const event = (tool, command = 'ls') => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command } });

test('run: pass-through, negazione conservata, opt-out, PowerShell', async () => {
  const input = event('Bash');
  assert.deepEqual(await gateRtk.run(input, text => text, {}), {});
  const denial = { exitCode: 2, stderr: 'no', stdout: '{"x":1}' };
  assert.equal(await gateRtk.run(input, () => denial, {}), denial);
  let calls = 0;
  const count = () => { calls++; return denial; };
  assert.deepEqual(await gateRtk.run(input, count, { GATEGUARD_DISABLED: '1' }), {});
  assert.deepEqual(await gateRtk.run(event('PowerShell'), count, {}), {});
  assert.equal(calls, 0);
  assert.deepEqual(await gateRtk.run(input, async text => text, {}), {});
});

test('run: evento non valido e risultato inatteso', async () => {
  const message = 'Expected a Claude Code Bash or PowerShell PreToolUse event.';
  const gate = () => { throw Error('non deve essere chiamato'); };
  for (const bad of [JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'x' } }),
    event('Read'), JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: {} })]) {
    await assert.rejects(gateRtk.run(bad, gate, {}), { message });
  }
  for (const odd of ['altro', null, undefined]) {
    await assert.rejects(gateRtk.run(event('Bash'), () => odd, {}), { message: 'Unexpected ECC GateGuard result.' });
  }
});

test('hook come processo con vecchia registrazione a tre argomenti e rtk inesistente', t => {
  const dir = temporary(t);
  const gate = path.join(dir, 'gate.js');
  fs.writeFileSync(gate, 'exports.run = text => text;');
  const hook = path.join(root, '.claude', 'hooks', 'gateguard-rtk.cjs');
  const result = spawnSync(process.execPath, [hook, gate, path.join(dir, 'rtk-inesistente')], { input: event('Bash'), encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
  const bad = spawnSync(process.execPath, [hook, gate], { input: 'non json', encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^Caronte GateGuard: /);
});

test('retireRtk: env nullo, valore numerico o stringa vuota restano conservati', () => {
  for (const env of [null, { RTK_DB_PATH: 5 }, { RTK_CONFIG_DIR: '' }]) {
    const settings = { env: env && { ...env } };
    setup.retireRtk('/proj', settings, {});
    assert.deepEqual(settings, { env });
  }
});

test('migrateGateHook: un gruppo senza hooks non blocca né sposta gli altri', () => {
  const stray = { matcher: 'Read' };
  const other = group('Read', cmd('a'));
  const settings = withGroups(stray, other);
  assert.equal(setup.migrateGateHook(settings), 0);
  assert.deepEqual(settings, withGroups({ matcher: 'Read' }, group('Read', cmd('a'))));
  const mixed = withGroups(stray, group('^(Bash|PowerShell)$', oldGate()));
  assert.equal(setup.migrateGateHook(mixed), 1);
  assert.deepEqual(mixed, withGroups({ matcher: 'Read' }, group('^Bash$', cmd('node', { args: [HOOK, '/g/gateguard-fact-force.js'], timeout: 20, onFailure: 'block' }))));
});

test('prepareGateGuard: settings senza hooks propongono la registrazione come prima installazione', t => {
  const { gate, bundled } = gateFixture(t);
  const settings = {};
  const result = setup.prepareGateGuard({ dry: false, settings, gateGuard: gate, bundledGateGuard: bundled, env: {} });
  assert.deepEqual(result, { hook: 'configured', path: gate, entry: entryFor(gate) });
  assert.deepEqual(settings, {});
});

// startupMessage
const TEL_ON = 'Caronte: telemetria locale attiva nei metadati Git del worktree; copre questa sessione e i suoi subagent. Registra esiti e conteggi, non prompt o codice. Disattiva con /caronte-telemetry-off';
const TEL_OFF = 'Caronte: telemetria locale disattivata per questo worktree. Riattiva con /caronte-telemetry-on';
const FIRST_INDEX = 'FastSkillRetrieval: primo indice di skill, agent e comandi in costruzione in background (circa 3 minuti). Poi si aggiorna da solo quando cambia qualcosa';
const PENDING_TAIL = ': si installano al prossimo caronte start (oppure con caronte update a sessione chiusa)';
const idle = { started: false, firstBuild: false };
const startup = (over = {}) => startupMessage({ telemetry: true, gateGuard: 'configurato', result: {}, indexing: idle, ...over });

test('startupMessage: telemetria attiva e spenta, nessun aggiornamento', () => {
  assert.equal(startup(), TEL_ON + '. Caronte: GateGuard configurato.');
  assert.equal(startup({ telemetry: false }), TEL_OFF + '. Caronte: GateGuard configurato.');
  assert.equal(startup({ result: { ecc: { version: '1.0.0', changed: false } } }), TEL_ON + '. Caronte: GateGuard configurato.');
});

test('startupMessage: ecc aggiornato e nome sconosciuto aggiornato', () => {
  assert.equal(startup({ result: { ecc: { version: '1.2.3', changed: true } } }),
    TEL_ON + '. Caronte: GateGuard configurato. ECC aggiornato a 1.2.3.');
  assert.equal(startup({ result: { altro: { version: '9.9.9', changed: true } } }),
    TEL_ON + '. Caronte: GateGuard configurato. altro aggiornato a 9.9.9.');
});

test('startupMessage: fsr e headroom con pending in un solo elenco', () => {
  const result = { fsr: { version: '0.3.0', changed: false, pending: '0.4.0 (bbbbbbbbbbbb)' }, headroom: { version: '0.44.0', changed: false, pending: '0.45.0' } };
  assert.equal(startup({ result }),
    TEL_ON + '. Caronte: GateGuard configurato. Disponibili FastSkillRetrieval 0.4.0 (bbbbbbbbbbbb), Headroom 0.45.0' + PENDING_TAIL + '.');
});

test('startupMessage: ecc con pending non citato; headroom aggiornato non ripetuto tra i disponibili', () => {
  assert.equal(startup({ result: { ecc: { version: '1.0.0', changed: false, pending: '1.1.0' } } }),
    TEL_ON + '. Caronte: GateGuard configurato.');
  const result = { headroom: { version: '0.45.0', changed: true, pending: '0.46.0' }, fsr: { version: '0.3.0', changed: false, pending: '0.4.0' } };
  assert.equal(startup({ result }),
    TEL_ON + '. Caronte: GateGuard configurato. Headroom aggiornato a 0.45.0. Disponibili FastSkillRetrieval 0.4.0' + PENDING_TAIL + '.');
});

test('startupMessage: la frase del primo indice solo con started e firstBuild', () => {
  const base = TEL_ON + '. Caronte: GateGuard configurato';
  assert.equal(startup({ indexing: { started: true, firstBuild: true } }), base + '. ' + FIRST_INDEX + '.');
  assert.equal(startup({ indexing: { started: true, firstBuild: false } }), base + '.');
  assert.equal(startup({ indexing: { started: false, firstBuild: true } }), base + '.');
});

test('prepareGateGuard: gruppo Bash con un hook senza args accanto a GateGuard ritrova il percorso salvato', t => {
  const { gate, bundled } = gateFixture(t);
  const settings = withGroups(group('^Bash$', cmd('echo ciao'), entryFor(gate).hooks[0]));
  const result = setup.prepareGateGuard({ dry: false, settings, bundledGateGuard: bundled, env: {} });
  assert.equal(result.path, gate);
  assert.equal(result.hook, 'configured');
});

test('retireRtkHooks: un solo gruppo Write con comando combinato rtk non cambia nulla', () => {
  const report = {};
  const settings = withGroups(group('Write', cmd('log.sh && rtk hook claude')));
  assert.equal(setup.retireRtkHooks(settings, 'f', report), 0);
  assert.deepEqual(report, {});
});

// hook di avvio come processo
const SYNC_HOOK = path.join(root, '.claude', 'hooks', 'sync-dependencies.cjs');
function runSync(t, input, { project = true, dir = temporary(t), home = temporary(t) } = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: home };
  delete env.FSR_HOME;
  delete env.CARONTE_HEADROOM_PATH;
  if (project) env.CLAUDE_PROJECT_DIR = dir; else delete env.CLAUDE_PROJECT_DIR;
  return spawnSync(process.execPath, [SYNC_HOOK], { input, encoding: 'utf8', env, cwd: dir });
}

test('sync-dependencies come processo: startup, resume, clear e JSON non valido', t => {
  const expected = TEL_OFF + '. Caronte: GateGuard non configurato.';
  for (const source of ['startup', 'resume']) {
    const result = runSync(t, JSON.stringify({ source }));
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), { systemMessage: expected });
  }
  const clear = runSync(t, JSON.stringify({ source: 'clear' }));
  assert.equal(clear.status, 0);
  assert.equal(clear.stdout, '');
  const bad = runSync(t, 'non json');
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /^Aggiornamento dipendenze del kit: /);
});

test('sync-dependencies come processo: senza CLAUDE_PROJECT_DIR usa il cwd dell’evento', t => {
  const { gate } = gateFixture(t);
  const dir = temporary(t);
  writeJson(path.join(dir, '.claude', 'settings.local.json'), withGroups(gateHookGroup(gate)));
  const result = runSync(t, JSON.stringify({ source: 'startup', cwd: dir }), { project: false, dir: temporary(t) });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), { systemMessage: TEL_OFF + '. Caronte: GateGuard configurato.' });
});

test('run: evento Bash senza tool_input è rifiutato', async () => {
  const input = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash' });
  await assert.rejects(gateRtk.run(input, () => { throw Error('non deve essere chiamato'); }, {}), /Expected a Claude Code/);
});

test('gateGuardStatus: un hook null accanto a GateGuard è ignorato', t => {
  const { gate } = gateFixture(t);
  const f = statusFixture(t, withGroups(group('^Bash$', null, gateHookGroup(gate).hooks[0])));
  assert.equal(gateGuardStatus(f.dir, f.env), 'configurato');
});
