const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { enforceWorker, CHAIN_PROFILE } = require('../.claude/routing/delivery.cjs');
const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
const { makeIndex } = require('./helpers/fsr-index.cjs');

const kit = path.resolve(__dirname, '..');
const created = [];
const config = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-chain-config-'));
const fsrDir = makeIndex();
for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_') && key !== 'CARONTE_SKILL_INDEX') delete process.env[key];
process.env.CLAUDE_CONFIG_DIR = config;
process.env.CARONTE_SKILL_INDEX = fsrDir;

function temporary() {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-chain-')));
  created.push(dir);
  return dir;
}
function project() {
  const root = temporary();
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true });
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  return root;
}
function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
const ev = (root, tool_name, tool_input, extra = {}) => ({ agent_id: 'c1', agent_type: CHAIN_PROFILE, tool_name, tool_input, cwd: root, ...extra });
const bash = (root, command, extra, input) => ev(root, 'Bash', { command, ...(input || {}) }, extra);

test.after(() => {
  for (const d of [...created, config, fsrDir]) fs.rmSync(d, { recursive: true, force: true });
});

test('(a) catena-icm: comandi icm ammessi', t => {
  // La verifica della guardia host è in formal-effects.test.cjs.
  t.mock.method(require('../.claude/routing/formal/effects.cjs'), 'ensureEffect', () => {});
  const root = temporary();
  for (const c of [
    'node .claude/routing/icm.cjs check .icm/x/run.json 01_a',
    'node .claude/routing/icm.cjs status .icm/x/run.json',
    'node .claude/routing/icm.cjs gate .icm/x/run.json 02_b',
  ]) assert.doesNotThrow(() => enforceWorker(root, bash(root, c)), c);
  for (const tool of ['Read', 'Grep', 'Glob']) assert.doesNotThrow(() => enforceWorker(root, ev(root, tool, { file_path: 'src/a.js', pattern: '*.js' })));
});

test('(a) catena-icm: comandi e strumenti negati', t => {
  t.mock.method(require('../.claude/routing/formal/effects.cjs'), 'ensureEffect', () => {});
  const root = temporary();
  const ok = 'node .claude/routing/icm.cjs check .icm/x/run.json 01_a';
  for (const c of [
    ok + ' && rm f', 'rm -rf .', 'cd .. && ' + ok, 'node .claude/routing/delivery.cjs apply abc report.json',
    ok + '; rm f', ok + ' | cat', ok + ' $(id)', 'rtk ' + ok,
  ]) assert.throws(() => enforceWorker(root, bash(root, c)), undefined, c);
  assert.throws(() => enforceWorker(root, bash(root, ok, undefined, { run_in_background: true })));
  assert.throws(() => enforceWorker(root, bash(root, ok, { cwd: path.join(root, '..') })));
  for (const tool of ['Edit', 'Write', 'MultiEdit']) assert.throws(() => enforceWorker(root, ev(root, tool, { file_path: 'a.txt', content: 'x' })), undefined, tool);
  assert.throws(() => enforceWorker(root, ev(root, 'WebFetch', { url: 'https://example.com', prompt: 'x' })));
});

test('(b) validatore: catena-icm con ICM_RUN senza ICM_STAGE e ROUTING catena', () => {
  const root = project();
  write(root, 'input.txt', 'a');
  write(root, 'contract-a.md', 'A');
  write(root, 'out-a.txt', 'A');
  write(root, '.icm/x/run.json', JSON.stringify({ version: 1, runId: 'chain-t', stages: [
    { id: 'a', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['out-a.txt'], dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
  const prompt = icm => 'OBIETTIVO: controlla lo stato del run\nINPUT: nessuno\nECC_QUERY: zzqq wwvv\nECC_TOOLS: []' + icm +
    '\nFATTI: run ICM esistente\nVINCOLI: sola lettura\nROUTING: catena\nUSCITA: stato del run\nVERIFICA: riporta lo stato e fermati';
  const event = icm => ({ tool_name: 'Agent', tool_input: { subagent_type: CHAIN_PROFILE, prompt: prompt(icm) } });
  assert.doesNotThrow(() => validate(event('\nICM_RUN: .icm/x/run.json'), root));
  assert.throws(() => validate(event(''), root));
});

test('(c) policy: classe catena', () => {
  const policy = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  assert.equal(policy.classes.catena.maxModel, 'haiku');
  assert.deepEqual(policy.classes.catena.preferred, ['catena-icm']);
});
