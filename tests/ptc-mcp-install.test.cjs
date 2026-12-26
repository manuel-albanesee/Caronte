const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Isolate from the developer's own Caronte installation.
for (const key of ['CARONTE_PTC_MCP', 'CARONTE_ECC_FULL', 'CARONTE_DELEGATION']) delete process.env[key];
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc mcp config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
const { install } = require('../install.cjs');
const ptcMcp = require('../ptc-mcp.cjs');

const kit = path.resolve(__dirname, '..');
const rules = ['mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate'];

function temporary(t) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc mcp-'));
  t.after(() => { delete process.env.CARONTE_PTC_MCP; fs.rmSync(p, { recursive: true, force: true }); });
  return p;
}
const json = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const settingsOf = root => json(root, '.claude/settings.local.json');

test('default: voce ptc in .mcp.json e solo le regole di lettura', t => {
  const root = temporary(t);
  install(root, false, null, true);
  const server = json(root, '.mcp.json').mcpServers.ptc;
  assert.deepEqual(server, { command: 'node', args: [path.join(fs.realpathSync(root), 'tools/ptc-local/ptc-mcp-server.cjs')] });
  const settings = settingsOf(root);
  for (const rule of rules) assert.ok(settings.permissions.allow.includes(rule));
  assert.equal(settings.permissions.allow.filter(rule => rule.startsWith('mcp__ptc__')).length, 2);
  assert.ok(settings.enabledMcpjsonServers.includes('ptc'));
  assert.deepEqual(install(root, false, null, true).changed, []);
});

test('preserva altri server e regole, ripara la voce ptc', t => {
  const root = temporary(t);
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { altro: { command: 'x' }, ptc: { command: 'sbagliato' } } }));
  fs.mkdirSync(path.join(root, '.claude'));
  fs.writeFileSync(path.join(root, '.claude/settings.local.json'), JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, enabledMcpjsonServers: ['altro'] }));
  install(root, false, null, true);
  const mcp = json(root, '.mcp.json');
  assert.deepEqual(mcp.mcpServers.altro, { command: 'x' });
  assert.equal(mcp.mcpServers.ptc.command, 'node');
  const settings = settingsOf(root);
  assert.ok(settings.permissions.allow.includes('Bash(ls)'));
  assert.deepEqual(settings.enabledMcpjsonServers, ['altro', 'ptc']);
});

test('.mcp.json non oggetto: errore', t => {
  const root = temporary(t);
  fs.writeFileSync(path.join(root, '.mcp.json'), '[]');
  assert.throws(() => install(root, false, null, true), /\.mcp\.json deve essere un oggetto/);
});

test('opt-out CARONTE_PTC_MCP=off: nessun file creato, voci di Caronte rimosse, quelle utente restano', t => {
  const root = temporary(t);
  process.env.CARONTE_PTC_MCP = 'off';
  install(root, false, null, true);
  assert.equal(fs.existsSync(path.join(root, '.mcp.json')), false);
  const first = settingsOf(root);
  assert.equal((first.permissions?.allow ?? []).some(rule => rule.startsWith('mcp__ptc__')), false);
  assert.equal((first.enabledMcpjsonServers ?? []).includes('ptc'), false);
  delete process.env.CARONTE_PTC_MCP;
  install(root, false, null, true);
  const mcp = json(root, '.mcp.json');
  mcp.mcpServers.altro = { command: 'x' };
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify(mcp));
  const settings = settingsOf(root);
  settings.permissions.allow.push('Bash(ls)');
  fs.writeFileSync(path.join(root, '.claude/settings.local.json'), JSON.stringify(settings));
  process.env.CARONTE_PTC_MCP = 'off';
  install(root, false, null, true);
  assert.deepEqual(Object.keys(json(root, '.mcp.json').mcpServers), ['altro']);
  const after = settingsOf(root);
  assert.ok(after.permissions.allow.includes('Bash(ls)'));
  assert.equal(after.enabledMcpjsonServers.includes('ptc'), false);
  assert.equal(after.permissions.allow.some(rule => rule.startsWith('mcp__ptc__')), false);
});

test('opt-out: una voce ptc personalizzata non viene toccata', t => {
  const root = temporary(t);
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { ptc: { command: 'mio' } } }));
  process.env.CARONTE_PTC_MCP = 'off';
  install(root, false, null, true);
  assert.deepEqual(json(root, '.mcp.json').mcpServers.ptc, { command: 'mio' });
});

test('--dry-run non scrive', t => {
  const root = temporary(t);
  const result = install(root, true, null, true);
  assert.equal(fs.existsSync(path.join(root, '.mcp.json')), false);
  assert.ok(result.changed.includes('.mcp.json'));
});

test('fsr e ptc insieme: un solo .mcp.json con entrambe le voci', () => {
  const fsrMcp = require('../fsr-mcp.cjs');
  const merged = ptcMcp.mergeMcp(fsrMcp.mergeMcp(undefined, { command: 'py' }), ptcMcp.serverEntry('/r'));
  assert.deepEqual(Object.keys(merged.mcpServers), ['fsr', 'ptc']);
  assert.deepEqual(ptcMcp.removeMcp(merged, ptcMcp.serverEntry('/r')).mcpServers, { fsr: { command: 'py' } });
  assert.equal(ptcMcp.removeMcp(undefined, ptcMcp.serverEntry('/r')), undefined);
});

test('removeMcp: existing senza mcpServers resta invariato', () => {
  const existing = {};
  assert.equal(ptcMcp.removeMcp(existing, ptcMcp.serverEntry('/r')), existing);
  assert.deepEqual(existing, {});
});

test('removeSettings: settings senza permissions restano senza permissions', () => {
  assert.deepEqual(ptcMcp.removeSettings({}), {});
  assert.deepEqual(ptcMcp.removeSettings({ model: 'x' }), { model: 'x' });
});

test('export esatti di fsr-mcp e ptc-mcp', () => {
  const fsrMcp = require('../fsr-mcp.cjs');
  assert.deepEqual(Object.keys(fsrMcp).sort(), ['READ_TOOLS', 'SERVER', 'allowRules', 'mergeMcp', 'mergeSettings', 'serverEntry']);
  assert.deepEqual(Object.keys(ptcMcp).sort(), ['READ_TOOLS', 'SERVER', 'allowRules', 'mergeMcp', 'mergeSettings', 'removeMcp', 'removeSettings', 'serverEntry']);
  assert.equal(fsrMcp.SERVER, 'fsr');
  assert.equal(ptcMcp.SERVER, 'ptc');
  assert.deepEqual(ptcMcp.READ_TOOLS, ['ptc_run', 'ptc_validate']);
  assert.deepEqual(fsrMcp.allowRules.slice(0, 1), ['mcp__fsr__search_capabilities']);
});

test('mcp-register: la fabbrica espone il nucleo condiviso', () => {
  const shared = require('../mcp-register.cjs')('zz', ['a']);
  assert.deepEqual(shared.allowRules, ['mcp__zz__a']);
  assert.deepEqual(Object.keys(shared).sort(), ['READ_TOOLS', 'SERVER', 'allowRules', 'mergeMcp', 'mergeSettings', 'removeMcp', 'removeSettings']);
});

test('versione rilasciata di ptc-locale/SKILL.md nota; personalizzata in conflitto', t => {
  const skill = '.claude/skills/ptc-locale/SKILL.md';
  const root = temporary(t);
  install(root, false, null, true);
  fs.writeFileSync(path.join(root, skill), 'personalizzato');
  assert.throws(() => install(root, false, null, true), /Conflitto, file personalizzato: \.claude\/skills\/ptc-locale\/SKILL\.md/);
});

const agentNames = ['Explore', 'decisione-opus', 'ecc-code-reviewer', 'ecc-csharp-reviewer', 'ecc-java-reviewer',
  'ecc-typescript-reviewer', 'ricerca-haiku', 'implementazione-haiku', 'implementazione-sonnet', 'ecc-tdd-guide',
  'ecc-build-error-resolver', 'ecc-java-build-resolver'];
const agentPath = name => '.claude/agents/' + name + '.md';
const toolsLine = name => fs.readFileSync(path.join(kit, agentPath(name)), 'utf8').split(/\r?\n/).find(line => line.startsWith('tools:'));

test('previous-files.json: ptcDefaultHashes con sedici esadecimali sha256', () => {
  const previous = JSON.parse(fs.readFileSync(path.join(kit, 'previous-files.json'), 'utf8'));
  assert.deepEqual(Object.keys(previous.ptcDefaultHashes).sort(), ['.claude/routing/delivery.cjs',
    '.claude/routing/policy.cjs', '.claude/settings.routing.example.json', '.claude/skills/ptc-locale/SKILL.md',
    ...agentNames.map(agentPath)].sort());
  for (const value of Object.values(previous.ptcDefaultHashes)) assert.match(value, /^[0-9a-f]{64}$/);
  for (const name of agentNames) assert.match(previous.ptcDefaultHashes[agentPath(name)], /^[0-9a-f]{64}$/);
});

test('profili agent: 7 di sola lettura senza Bash con le regole ptc nella riga tools, gli altri 8 no', () => {
  const withPtc = ['Explore', 'ricerca-haiku', 'decisione-opus', 'ecc-code-reviewer', 'ecc-csharp-reviewer',
    'ecc-java-reviewer', 'ecc-typescript-reviewer'];
  const without = ['implementazione-haiku', 'implementazione-sonnet', 'ecc-tdd-guide', 'ecc-build-error-resolver',
    'ecc-java-build-resolver', 'catena-icm', 'architetto-icm', 'ricerca-web-haiku'];
  assert.equal(withPtc.length, 7);
  assert.equal(without.length, 8);
  for (const name of withPtc) {
    assert.ok(agentNames.includes(name), name);
    const line = toolsLine(name);
    assert.ok(line, name);
    for (const rule of rules) assert.ok(line.includes(rule), name + ' ' + rule);
  }
  for (const name of without) {
    const line = toolsLine(name);
    for (const rule of rules) assert.ok(!(line ?? '').includes(rule), name + ' ' + rule);
  }
});

test('profilo rilasciato in ptcDefaultHashes aggiornato senza conflitto; altro contenuto in conflitto', t => {
  const rel = agentPath('ricerca-haiku');
  const read = file => fs.readFileSync(path.join(kit, file));
  const sha = value => require('node:crypto').createHash('sha256').update(value).digest('hex');
  const snapshotWith = released => {
    const previous = JSON.parse(read('previous-files.json').toString('utf8'));
    previous.ptcDefaultHashes[rel] = sha(released);
    const files = new Map([['previous-files.json', Buffer.from(JSON.stringify(previous))], ['CLAUDE.md', read('CLAUDE.md')],
      ['.claude/settings.routing.example.json', read('.claude/settings.routing.example.json')], [rel, read(rel)]]);
    return { revision: 'test', files };
  };
  const root = temporary(t);
  install(root, false, null, true);
  const released = 'versione rilasciata fittizia\n';
  fs.writeFileSync(path.join(root, rel), released);
  install(root, false, null, true, { snapshot: snapshotWith(released) });
  assert.deepEqual(fs.readFileSync(path.join(root, rel)), read(rel));
  fs.writeFileSync(path.join(root, rel), 'personalizzato non elencato\n');
  assert.throws(() => install(root, false, null, true, { snapshot: snapshotWith(released) }),
    /Conflitto, file personalizzato: \.claude\/agents\/ricerca-haiku\.md/);
});
