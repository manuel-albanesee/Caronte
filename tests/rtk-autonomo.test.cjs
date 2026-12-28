const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RTK_ALLOW, RTK_ASK, OBSOLETE_ASK, removeObsoleteAsk } = require('../rtk-permissions.cjs');
const { autonomousRtkHookFiles, prepareRtk } = require('../rtk-setup.cjs');
const { isAutonomousRtkHook } = require('../.claude/hooks/gateguard-rtk.cjs');
const { gateRtkStatus } = require('../.claude/hooks/sync-dependencies.cjs');
const { syncRtkPermissions } = require('../install.cjs');

const HOOK_A = String.raw`R=$(command -v rtk 2>/dev/null || echo "$HOME/.headroom/bin/rtk"); if "$R" hook --help >/dev/null 2>&1; then exec "$R" hook claude; fi; exit 0`;
const GATE = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const OLD_ASK = [
  'Bash(node *delivery.cjs apply:*)', 'PowerShell(node *delivery.cjs apply:*)',
  'Bash(node *caronte.cjs isolate enable:*)', 'Bash(node *caronte.cjs isolate disable:*)',
  'PowerShell(node *caronte.cjs isolate enable:*)', 'PowerShell(node *caronte.cjs isolate disable:*)',
  'Bash(rtk node *delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply:*)',
];
const NEW_ASK = OLD_ASK.map(rule => rule.replace(/:\*\)$/, '*)'));
const MESSAGE_END = '. Rimuovili e rilancia l\'installazione.';
const MESSAGE_START = 'Sequenza GateGuard → RTK impossibile: hook RTK autonomi in ';
const UNVERIFIABLE = 'Impossibile verificare la presenza di hook RTK autonomi nei settings utente.';

function temporary(t) {
  const p = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rtk autonomo-')));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
const cmd = command => ({ type: 'command', command });
const bashGroup = (...hooks) => ({ matcher: 'Bash', hooks });
const withGroups = (...groups) => ({ hooks: { PreToolUse: groups } });
const autonomousSettings = () => withGroups(bashGroup(cmd('rtk hook claude')));
const STANDARD = () => ({ type: 'command', command: 'rtk', args: ['hook', 'claude'], timeout: 5 });
const message = (...files) => MESSAGE_START + files.join(', ') + MESSAGE_END;

function config(overrides = {}) {
  return { dry: true, project: {}, settings: { hooks: {} }, ...overrides };
}
function options(t, extra = {}) {
  const home = temporary(t);
  return { home, platform: 'linux', env: { PATH: '' }, lookup: () => null, run: () => { throw Error('run non atteso'); }, userSettings: {}, ...extra };
}
function writeJson(file, value, bom = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, (bom ? '\uFEFF' : '') + (typeof value === 'string' ? value : JSON.stringify(value)));
}

// T2
test('removeObsoleteAsk toglie le 8 regole vecchie e conserva il resto', () => {
  assert.deepEqual([...OBSOLETE_ASK], OLD_ASK);
  const settings = { permissions: { ask: [...OLD_ASK, 'Bash(utente)', ...NEW_ASK] } };
  assert.equal(removeObsoleteAsk(settings), settings);
  assert.deepEqual(settings.permissions.ask, ['Bash(utente)', ...NEW_ASK]);
  removeObsoleteAsk(settings);
  assert.deepEqual(settings.permissions.ask, ['Bash(utente)', ...NEW_ASK]);
});

test('removeObsoleteAsk non crea chiavi e rifiuta ask non lista', () => {
  const empty = {};
  removeObsoleteAsk(empty);
  assert.deepEqual(empty, {});
  const noAsk = { permissions: {} };
  removeObsoleteAsk(noAsk);
  assert.deepEqual(noAsk, { permissions: {} });
  assert.throws(() => removeObsoleteAsk({ permissions: { ask: 'x' } }), /permissions\.ask non valido/);
});

// T4
test('nessuna regola ask unisce un * interno al suffisso :*', () => {
  const example = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.claude', 'settings.routing.example.json'), 'utf8'));
  const distributed = [...(example.permissions?.ask ?? []), ...RTK_ASK];
  assert.ok(distributed.length > 0);
  for (const rule of distributed) assert.ok(!(rule.endsWith(':*)') && rule.slice(0, -3).includes('*')), rule);
  for (const rule of OBSOLETE_ASK) assert.ok(distributed.includes(rule.replace(/:\*\)$/, '*)')), rule);
});

// T5
test('autonomousRtkHookFiles: solo file con hook, nell\'ordine dato', () => {
  const bad = autonomousSettings();
  assert.deepEqual(autonomousRtkHookFiles([]), []);
  assert.deepEqual(autonomousRtkHookFiles([['a', null], ['b', bad], ['c', {}], ['d', bad]]), ['b', 'd']);
  assert.deepEqual(autonomousRtkHookFiles([['z', bad], ['a', bad]]), ['z', 'a']);
});

test('autonomousRtkHookFiles scarta i settings senza hook valido', () => {
  const hook = cmd('rtk hook claude');
  const cases = {
    null: null,
    'PreToolUse assente': { hooks: {} },
    'senza hooks': {},
    'PreToolUse non lista': { hooks: { PreToolUse: { matcher: 'Bash', hooks: [hook] } } },
    'matcher Edit': withGroups({ matcher: 'Edit', hooks: [hook] }),
    'espressione non valida': withGroups({ matcher: '(', hooks: [hook] }),
    'gruppo senza hooks': withGroups({ matcher: 'Bash' }),
    'hooks non lista': withGroups({ matcher: 'Bash', hooks: {} }),
    'hook non autonomo': withGroups(bashGroup(cmd('node altro.cjs'))),
  };
  for (const [name, settings] of Object.entries(cases)) {
    assert.deepEqual(autonomousRtkHookFiles([['f', settings]]), [], name);
  }
});

test('autonomousRtkHookFiles accetta il gruppo senza matcher e il matcher che include Bash', () => {
  const hook = cmd('rtk hook claude');
  assert.deepEqual(autonomousRtkHookFiles([['f', withGroups({ hooks: [hook] })]]), ['f']);
  assert.deepEqual(autonomousRtkHookFiles([['g', withGroups({ matcher: 'Bash|Edit', hooks: [cmd('x'), hook] })]]), ['g']);
});

// prepareRtk
test('prepareRtk nomina il solo file di progetto', t => {
  assert.throws(() => prepareRtk(config({ project: autonomousSettings() }), options(t)), { message: message('.claude/settings.json') });
});

test('prepareRtk nomina il file utente con CLAUDE_CONFIG_DIR', t => {
  const dir = temporary(t);
  const opts = options(t, { env: { PATH: '', CLAUDE_CONFIG_DIR: dir }, userSettings: autonomousSettings() });
  assert.throws(() => prepareRtk(config(), opts), { message: message(path.join(dir, 'settings.json')) });
});

test('prepareRtk nomina il file utente nella home senza CLAUDE_CONFIG_DIR', t => {
  const opts = options(t, { userSettings: autonomousSettings() });
  assert.throws(() => prepareRtk(config(), opts), { message: message(path.join(opts.home, '.claude', 'settings.json')) });
});

test('prepareRtk nomina il solo file locale', t => {
  assert.throws(() => prepareRtk(config({ settings: autonomousSettings() }), options(t)), { message: message('.claude/settings.local.json') });
});

test('prepareRtk nomina i tre file in ordine', t => {
  const opts = options(t, { userSettings: autonomousSettings() });
  const expected = message('.claude/settings.json', path.join(opts.home, '.claude', 'settings.json'), '.claude/settings.local.json');
  assert.throws(() => prepareRtk(config({ project: autonomousSettings(), settings: autonomousSettings() }), opts), { message: expected });
});

test('prepareRtk riconosce l\'hook A nei settings utente', t => {
  const opts = options(t, { userSettings: withGroups(bashGroup(cmd(HOOK_A))) });
  assert.throws(() => prepareRtk(config(), opts), { message: message(path.join(opts.home, '.claude', 'settings.json')) });
});

test('prepareRtk toglie l\'hook standard dal locale senza errore di conflitto', t => {
  const settings = withGroups(bashGroup(STANDARD()));
  const result = prepareRtk(config({ settings }), options(t));
  assert.deepEqual(settings.hooks.PreToolUse, []);
  assert.equal(result.binary, 'missing');
});

test('prepareRtk non toglie un hook standard con campi diversi', t => {
  for (const change of [{ timeout: 10 }, { extra: 1 }, { command: 'rtk.exe' }]) {
    const settings = withGroups(bashGroup({ ...STANDARD(), ...change }));
    assert.throws(() => prepareRtk(config({ settings }), options(t)), { message: message('.claude/settings.local.json') });
    assert.equal(settings.hooks.PreToolUse[0].hooks.length, 1);
  }
  const other = withGroups(bashGroup({ ...STANDARD(), args: ['hook', 'altro'] }));
  assert.equal(prepareRtk(config({ settings: other }), options(t)).binary, 'missing');
  assert.equal(other.hooks.PreToolUse[0].hooks.length, 1);
});

test('prepareRtk legge i settings utente dal disco: file con hook', t => {
  const dir = temporary(t);
  writeJson(path.join(dir, 'settings.json'), autonomousSettings());
  const opts = options(t, { env: { PATH: '', CLAUDE_CONFIG_DIR: dir } });
  delete opts.userSettings;
  assert.throws(() => prepareRtk(config(), opts), { message: message(path.join(dir, 'settings.json')) });
});

test('prepareRtk legge i settings utente dalla home senza CLAUDE_CONFIG_DIR', t => {
  const opts = options(t);
  delete opts.userSettings;
  writeJson(path.join(opts.home, '.claude', 'settings.json'), autonomousSettings());
  assert.throws(() => prepareRtk(config(), opts), { message: message(path.join(opts.home, '.claude', 'settings.json')) });
});

test('prepareRtk con BOM nei settings utente rileva l\'hook', t => {
  const opts = options(t);
  delete opts.userSettings;
  writeJson(path.join(opts.home, '.claude', 'settings.json'), autonomousSettings(), true);
  assert.throws(() => prepareRtk(config(), opts), { message: message(path.join(opts.home, '.claude', 'settings.json')) });
});

test('prepareRtk: CLAUDE_CONFIG_DIR prevale sulla home', t => {
  const dir = temporary(t);
  const opts = options(t, { env: { PATH: '', CLAUDE_CONFIG_DIR: dir } });
  delete opts.userSettings;
  writeJson(path.join(opts.home, '.claude', 'settings.json'), autonomousSettings());
  assert.equal(prepareRtk(config(), opts).binary, 'missing');
});

test('prepareRtk: file utente assente vale come settings vuoti', t => {
  const opts = options(t);
  delete opts.userSettings;
  const result = prepareRtk(config(), opts);
  assert.equal(result.binary, 'missing');
  assert.equal(result.hook, 'unavailable');
});

test('prepareRtk: JSON utente non valido non è verificabile', t => {
  const opts = options(t);
  delete opts.userSettings;
  writeJson(path.join(opts.home, '.claude', 'settings.json'), '{non json');
  assert.throws(() => prepareRtk(config(), opts), { message: UNVERIFIABLE });
});

test('prepareRtk con userSettings null passato non è verificabile', t => {
  assert.throws(() => prepareRtk(config(), options(t, { userSettings: null })), { message: UNVERIFIABLE });
});

test('prepareRtk: percorso buono senza RTK né installatori', t => {
  const result = prepareRtk(config(), options(t));
  assert.equal(result.binary, 'missing');
  assert.equal(result.hook, 'unavailable');
  assert.equal(typeof result.error, 'string');
});

// gateRtkStatus
function statusFixture(t) {
  const root = temporary(t);
  const configDir = temporary(t);
  return {
    root, configDir, env: { CLAUDE_CONFIG_DIR: configDir },
    local: value => writeJson(path.join(root, '.claude', 'settings.local.json'), value),
    project: value => writeJson(path.join(root, '.claude', 'settings.json'), value),
    user: value => writeJson(path.join(configDir, 'settings.json'), value),
  };
}
const coordinatorHook = (...args) => ({ type: 'command', command: 'node', args: [GATE, ...args] });
const NO_HOOK = 'disattivata: hook sequenziale assente';
const INDETERMINATE = 'indeterminato: eseguibile o modulo non trovato';

test('gateRtkStatus: file assenti', t => {
  const f = statusFixture(t);
  assert.equal(gateRtkStatus(f.root, f.env), NO_HOOK);
});

test('gateRtkStatus: PreToolUse non lista, JSON non valido, BOM', t => {
  const f = statusFixture(t);
  f.local({ hooks: { PreToolUse: {} } });
  assert.equal(gateRtkStatus(f.root, f.env), 'indeterminato: hook PreToolUse non valido');
  f.local('{non json');
  assert.equal(gateRtkStatus(f.root, f.env), 'indeterminato: settings non leggibili');
  writeJson(path.join(f.root, '.claude', 'settings.local.json'), autonomousSettings(), true);
  assert.equal(gateRtkStatus(f.root, f.env), 'conflitto: RTK autonomo senza GateGuard');
});

test('gateRtkStatus ignora matcher Edit, espressioni non valide, gruppi e settings senza hooks', t => {
  const f = statusFixture(t);
  const hook = cmd('rtk hook claude');
  f.local(withGroups({ matcher: 'Edit', hooks: [hook] }));
  assert.equal(gateRtkStatus(f.root, f.env), NO_HOOK);
  f.local(withGroups({ matcher: '(', hooks: [hook] }));
  assert.equal(gateRtkStatus(f.root, f.env), NO_HOOK);
  f.local(withGroups({ matcher: 'Bash' }));
  assert.equal(gateRtkStatus(f.root, f.env), NO_HOOK);
  f.local({});
  assert.equal(gateRtkStatus(f.root, f.env), NO_HOOK);
});

test('gateRtkStatus: coordinatore e autonomo, solo autonomo, hook A', t => {
  const f = statusFixture(t);
  f.local(withGroups(bashGroup(coordinatorHook(), cmd('rtk hook claude'))));
  assert.equal(gateRtkStatus(f.root, f.env), 'conflitto: hook RTK autonomo rilevato');
  f.local(withGroups(bashGroup(cmd('rtk hook claude'))));
  assert.equal(gateRtkStatus(f.root, f.env), 'conflitto: RTK autonomo senza GateGuard');
  f.local(withGroups(bashGroup(cmd(HOOK_A))));
  assert.equal(gateRtkStatus(f.root, f.env), 'conflitto: RTK autonomo senza GateGuard');
  f.local(withGroups(bashGroup(coordinatorHook()), bashGroup(cmd(HOOK_A))));
  assert.equal(gateRtkStatus(f.root, f.env), 'conflitto: hook RTK autonomo rilevato');
});

test('gateRtkStatus legge anche settings di progetto e utente', t => {
  const f = statusFixture(t);
  f.project(withGroups(bashGroup(coordinatorHook())));
  f.user(withGroups(bashGroup(cmd('rtk hook claude'))));
  assert.equal(gateRtkStatus(f.root, f.env), 'conflitto: hook RTK autonomo rilevato');
});

test('gateRtkStatus: eseguibili mancanti', t => {
  const f = statusFixture(t);
  const bin = temporary(t);
  const rtk = path.join(bin, 'rtk');
  const gate = path.join(bin, 'gateguard-fact-force.js');
  fs.writeFileSync(rtk, '');
  fs.writeFileSync(gate, '');
  const cases = [
    [[gate]],
    [['', path.join(bin, 'inesistente', 'rtk')]],
    [[gate, path.join(bin, 'inesistente', 'rtk')]],
    [[path.join(bin, 'inesistente', 'gateguard-fact-force.js'), rtk]],
  ];
  for (const [args] of cases) {
    f.local(withGroups(bashGroup(coordinatorHook(...args))));
    assert.equal(gateRtkStatus(f.root, f.env), INDETERMINATE, args.join('|'));
  }
});

test('gateRtkStatus: configurazioni complete', t => {
  const f = statusFixture(t);
  const bin = temporary(t);
  const rtk = path.join(bin, 'rtk');
  const gate = path.join(bin, 'gateguard-fact-force.js');
  fs.writeFileSync(rtk, '');
  fs.writeFileSync(gate, '');
  f.local(withGroups(bashGroup(coordinatorHook('', rtk))));
  assert.equal(gateRtkStatus(f.root, f.env), 'configurata: RTK obbligatorio, GateGuard non configurato');
  f.local(withGroups(bashGroup(coordinatorHook(gate, rtk))));
  assert.equal(gateRtkStatus(f.root, f.env), 'configurata: GateGuard → RTK obbligatorio');
  assert.equal(gateRtkStatus(f.root, { ...f.env, ECC_GATEGUARD: 'off' }), 'configurata: RTK obbligatorio, GateGuard disattivato nell’ambiente');
  assert.equal(gateRtkStatus(f.root, { ...f.env, GATEGUARD_DISABLED: '1' }), 'configurata: RTK obbligatorio, GateGuard disattivato nell’ambiente');
});

test('gateRtkStatus riconosce RTK.EXE e GateGuard-Fact-Force.js', t => {
  const f = statusFixture(t);
  const bin = temporary(t);
  const rtk = path.join(bin, 'RTK.EXE');
  const gate = path.join(bin, 'GateGuard-Fact-Force.js');
  fs.writeFileSync(rtk, '');
  fs.writeFileSync(gate, '');
  f.local(withGroups(bashGroup(coordinatorHook(gate, rtk))));
  assert.equal(gateRtkStatus(f.root, f.env), 'configurata: GateGuard → RTK obbligatorio');
});

// syncRtkPermissions
test('syncRtkPermissions: regole vecchie tolte con RTK attivo', () => {
  const settings = { permissions: { ask: [...OLD_ASK, 'Bash(utente)'] } };
  syncRtkPermissions(settings, { configureRtk: () => {}, status: { executable: '/x' }, automatic: false });
  for (const rule of OLD_ASK) assert.ok(!settings.permissions.ask.includes(rule), rule);
  assert.ok(settings.permissions.ask.includes('Bash(utente)'));
  for (const rule of [...RTK_ALLOW]) assert.ok(settings.permissions.allow.includes(rule), rule);
  for (const rule of [...RTK_ASK]) assert.ok(settings.permissions.ask.includes(rule), rule);
});

test('syncRtkPermissions: RTK con errore toglie le regole RTK', () => {
  const settings = { permissions: { allow: [...RTK_ALLOW, 'Bash(utente)'], ask: [...OLD_ASK, ...RTK_ASK] } };
  syncRtkPermissions(settings, { configureRtk: () => {}, status: { executable: '/x', error: 'e' }, automatic: false });
  assert.deepEqual(settings.permissions.allow, ['Bash(utente)']);
  assert.deepEqual(settings.permissions.ask, []);
});

test('syncRtkPermissions: automatico senza RTK toglie le regole RTK', () => {
  const settings = { permissions: { allow: [...RTK_ALLOW, 'Bash(utente)'], ask: [...OLD_ASK, ...RTK_ASK] } };
  syncRtkPermissions(settings, { configureRtk: null, status: null, automatic: true });
  assert.deepEqual(settings.permissions.allow, ['Bash(utente)']);
  assert.deepEqual(settings.permissions.ask, []);
});

test('syncRtkPermissions: manuale senza RTK lascia le regole dell\'utente e non aggiunge nulla', () => {
  const settings = { permissions: { allow: ['Bash(utente)'], ask: [...OLD_ASK, 'Bash(altra)'] } };
  syncRtkPermissions(settings, { configureRtk: null, status: null, automatic: false });
  assert.deepEqual(settings.permissions.allow, ['Bash(utente)']);
  assert.deepEqual(settings.permissions.ask, ['Bash(altra)']);
});

test('syncRtkPermissions: automatico con RTK configurato applica le regole', () => {
  const executable = '/opt/rtk';
  const settings = {
    env: { CARONTE_RTK_EXECUTABLE: executable },
    hooks: { PreToolUse: [bashGroup(coordinatorHook('', executable))] },
    permissions: { ask: [...OLD_ASK] },
  };
  syncRtkPermissions(settings, { configureRtk: null, status: null, automatic: true });
  assert.deepEqual(settings.permissions.allow, [...RTK_ALLOW]);
  assert.deepEqual(settings.permissions.ask, [...RTK_ASK]);
});

// T6
test('isAutonomousRtkHook: casi veri', () => {
  const texts = [
    HOOK_A, 'rtk hook claude', 'rtk hook claude; exit 0', 'rtk hook claude && true', 'sh -c "rtk hook claude"',
    'RTK=$(command -v rtk); "${RTK}" hook claude', 'bash ~/.claude/hooks/rtk-rewrite.sh', 'rtk-rewrite.sh',
  ];
  for (const text of texts) assert.equal(isAutonomousRtkHook(cmd(text)), true, text);
  assert.equal(isAutonomousRtkHook({ type: 'command', command: 'C:\\bin\\rtk.exe', args: ['hook', 'claude'] }), true);
  assert.equal(isAutonomousRtkHook({ type: 'command', command: 'rtk', args: ['hook', 'claude'] }), true);
});

test('isAutonomousRtkHook: casi falsi', () => {
  const texts = [
    'R=$(command -v rtk); "$R" hook --help', '"$X" hook claude', 'node rtk-setup.cjs; "$R" hook claude',
    'rtk hook claudex', 'rtk hook claude-code', 'rtk gain', '',
  ];
  for (const text of texts) assert.equal(isAutonomousRtkHook(cmd(text)), false, text);
  assert.equal(isAutonomousRtkHook(coordinatorHook('', '/x/rtk')), false);
  assert.equal(isAutonomousRtkHook({ type: 'prompt', command: HOOK_A }), false);
  assert.equal(isAutonomousRtkHook(null), false);
  assert.equal(isAutonomousRtkHook(undefined), false);
  assert.equal(isAutonomousRtkHook({ type: 'command' }), false);
  assert.equal(isAutonomousRtkHook({ type: 'command', args: ['hook', 'claude'] }), false);
  assert.equal(isAutonomousRtkHook({ type: 'command', command: 'rtk', args: ['x', 'claude'] }), false);
  assert.equal(isAutonomousRtkHook({ type: 'command', command: 'rtk', args: ['hook', 'x'] }), false);
  assert.equal(isAutonomousRtkHook({ type: 'command', command: 'node', args: ['hook', 'claude'] }), false);
});
