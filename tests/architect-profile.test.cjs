const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const delivery = require('../.claude/routing/delivery.cjs');
const { enforceWorker, ARCHITECT_PROFILE } = delivery;
const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
const policyRules = require('../.claude/routing/policy.cjs');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
const { makeIndex } = require('./helpers/fsr-index.cjs');

const kit = path.resolve(__dirname, '..');
const created = [];
const config = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-architect-config-'));
const fsrDir = makeIndex();
for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_') && !['CARONTE_SKILL_INDEX', 'CARONTE_FORMAL_TOOLS'].includes(key)) delete process.env[key];
process.env.CLAUDE_CONFIG_DIR = config;
process.env.CARONTE_SKILL_INDEX = fsrDir;

function temporary() {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-architect-')));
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
function gitRoot() {
  const root = temporary();
  gitInit(root);
  return root;
}
function gitInit(root) {
  assert.equal(require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: root }).status, 0);
}
const register = (root, ...runs) => { for (const r of runs) delivery.registerArchitectRun(root, '.icm/' + r + '/run.json'); };
const ev = (root, tool_name, tool_input, extra = {}) => ({ agent_id: 'a1', agent_type: ARCHITECT_PROFILE, tool_name, tool_input, cwd: root, ...extra });
const bash = (root, command, extra, input) => ev(root, 'Bash', { command, ...(input || {}) }, extra);
const writeTo = (root, file_path, tool = 'Write') => ev(root, tool, { file_path, content: 'x' });

// Fixture locale solo per valutare la policy: non esegue strumenti o scritture.
function policyHost(t) {
  const effects = require('../.claude/routing/formal/effects.cjs');
  const names = new Set(['Write', 'Edit', 'MultiEdit', 'Bash', 'PowerShell', 'mcp__fsr__search_capabilities', 'host.apply']);
  for (const method of ['ensureEffect', 'checkEffect']) {
    const real = effects[method];
    t.mock.method(effects, method, (root, name) => names.has(name) ? undefined : real(root, name));
  }
}
test.after(() => {
  for (const d of [...created, config, fsrDir]) fs.rmSync(d, { recursive: true, force: true });
});

test('(a) profilo: costante e file agent', () => {
  assert.equal(ARCHITECT_PROFILE, 'architetto-icm');
  const text = fs.readFileSync(path.join(kit, '.claude', 'agents', 'architetto-icm.md'), 'utf8');
  assert.match(text, /^name: architetto-icm$/m);
  assert.match(text, /^model: claude-opus-5-5$/m);
  assert.match(text, /^effort: high$/m);
});

test('(b) scritture ammesse in .icm (run.json, CONTEXT.md, file nuovi)', t => {
  policyHost(t);
  const root = gitRoot();
  register(root, 'x', 'nuovo');
  fs.mkdirSync(path.join(root, '.icm', 'x', '01_a'), { recursive: true });
  for (const f of ['.icm/x/run.json', '.icm/x/01_a/CONTEXT.md', '.icm/nuovo/run.json', '.icm/x/02_b/input/CONTEXT.md', path.join(root, '.icm', 'x', 'run.json')]) {
    for (const tool of ['Write', 'Edit', 'MultiEdit']) assert.doesNotThrow(() => enforceWorker(root, writeTo(root, f, tool)), tool + ' ' + f);
  }
  for (const tool of ['Read', 'Grep', 'Glob', 'mcp__fsr__search_capabilities']) {
    assert.doesNotThrow(() => enforceWorker(root, ev(root, tool, { file_path: 'src/a.js', pattern: '*.js' })), tool);
  }
});

test('(b) scritture negate: fuori da .icm, .state-*, output, .. e prefissi simili', t => {
  policyHost(t);
  const root = gitRoot();
  register(root, 'x');
  fs.mkdirSync(path.join(root, '.icm', 'x'), { recursive: true });
  for (const f of [
    'src/a.js', 'run.json', '.claude/routing/policy.json', '.icm-altro/run.json', '.icm',
    '.icm/x/.state-abc/receipt.json', '.icm/.state-run/a.json',
    '.icm/x/01_a/output/a/handoff.md', '.icm/x/output/f.md', '.icm/output/f.md',
    '.icm/../src/a.js', '.icm/x/../../src/a.js', path.join(os.tmpdir(), 'fuori.txt'),
  ]) {
    for (const tool of ['Write', 'Edit', 'MultiEdit']) assert.throws(() => enforceWorker(root, writeTo(root, f, tool)), undefined, tool + ' ' + f);
  }
});

test('(b) scritture negate tramite symlink verso l\'esterno', t => {
  policyHost(t);
  const root = gitRoot(), outside = temporary();
  fs.mkdirSync(path.join(root, '.icm'), { recursive: true });
  register(root, 'esterno');
  try { fs.symlinkSync(outside, path.join(root, '.icm', 'esterno'), 'dir'); } catch (e) {
    if (process.platform === 'win32') return t.skip('symlink non creabile su Windows: ' + e.message);
    throw e;
  }
  assert.throws(() => enforceWorker(root, writeTo(root, '.icm/esterno/run.json')));
  assert.throws(() => enforceWorker(root, writeTo(root, '.icm/esterno/nuova/CONTEXT.md')));
});

test('(b) scrittura negata su run non registrato', t => {
  policyHost(t);
  const root = gitRoot();
  register(root, 'x');
  for (const tool of ['Write', 'Edit', 'MultiEdit']) {
    assert.throws(() => enforceWorker(root, writeTo(root, '.icm/altro/run.json', tool)), /run del brief|registrat/i, tool);
  }
  assert.throws(() => enforceWorker(gitRoot(), writeTo(root, '.icm/x/run.json')), /run del brief|registrat/i);
});

test('(b) scrittura negata dopo la scadenza della registrazione', t => {
  policyHost(t);
  const root = gitRoot();
  assert.equal(typeof delivery.ARCHITECT_TTL_MS, 'number');
  delivery.registerArchitectRun(root, '.icm/x/run.json', Date.now() - delivery.ARCHITECT_TTL_MS - 1000);
  assert.throws(() => enforceWorker(root, writeTo(root, '.icm/x/run.json')), /run del brief|registrat/i);
  delivery.registerArchitectRun(root, '.icm/y/run.json');
  assert.doesNotThrow(() => enforceWorker(root, writeTo(root, '.icm/y/run.json')));
});

test('(b) maiuscole: output e .state- negati anche con run registrato', t => {
  policyHost(t);
  const root = gitRoot();
  register(root, 'x');
  for (const f of ['.icm/x/OUTPUT/f.md', '.icm/x/.STATE-a/r.json', '.icm/x/01_a/Output/a.md']) {
    for (const tool of ['Write', 'Edit', 'MultiEdit']) assert.throws(() => enforceWorker(root, writeTo(root, f, tool)), undefined, tool + ' ' + f);
  }
});

test('(b) symlink pendente in .icm negato', t => {
  policyHost(t);
  const root = gitRoot(), outside = temporary();
  fs.mkdirSync(path.join(root, '.icm', 'x'), { recursive: true });
  register(root, 'x');
  try { fs.symlinkSync(path.join(outside, 'manca'), path.join(root, '.icm', 'x', 'link.md')); } catch (e) {
    if (process.platform === 'win32') return t.skip('symlink non creabile su Windows: ' + e.message);
    throw e;
  }
  for (const tool of ['Write', 'Edit', 'MultiEdit']) assert.throws(() => enforceWorker(root, writeTo(root, '.icm/x/link.md', tool)), undefined, tool);
});

test('(c) Bash: solo icm.cjs status|gate in primo piano', t => {
  policyHost(t);
  const root = temporary();
  for (const c of [
    'node .claude/routing/icm.cjs status .icm/x/run.json',
    'node .claude/routing/icm.cjs gate .icm/x/run.json',
    'node .claude/routing/icm.cjs gate .icm/x/run.json 02_b',
  ]) for (const tool of ['Bash', 'PowerShell']) assert.doesNotThrow(() => enforceWorker(root, ev(root, tool, { command: c })), tool + ' ' + c);
  const ok = 'node .claude/routing/icm.cjs gate .icm/x/run.json 02_b';
  for (const c of [
    'node .claude/routing/icm.cjs check .icm/x/run.json 01_a', ok + ' && rm f', ok + '; rm f', ok + ' | cat', ok + ' $(id)',
    'cd .. && ' + ok, 'rtk ' + ok, 'rm -rf .', 'node .claude/routing/delivery.cjs apply abc report.json', 'echo x > .icm/x/run.json',
  ]) assert.throws(() => enforceWorker(root, bash(root, c)), undefined, c);
  assert.throws(() => enforceWorker(root, bash(root, ok, undefined, { run_in_background: true })));
  assert.throws(() => enforceWorker(root, bash(root, ok, { cwd: path.join(root, '..') })));
});

test('(c) web e strumenti non previsti negati', t => {
  policyHost(t);
  const root = temporary();
  assert.throws(() => enforceWorker(root, ev(root, 'WebFetch', { url: 'https://example.com', prompt: 'x' })));
  assert.throws(() => enforceWorker(root, ev(root, 'WebSearch', { query: 'x' })));
  assert.throws(() => enforceWorker(root, ev(root, 'NotebookEdit', { notebook_path: '.icm/x/a.ipynb' })));
});

test('(d) isolamento strict: scritture negate con messaggio esplicito, letture ammesse', t => {
  policyHost(t);
  const root = gitRoot();
  register(root, 'x');
  const saved = {};
  const env = { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock', CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit) };
  for (const k of Object.keys(env)) { saved[k] = process.env[k]; process.env[k] = env[k]; }
  try {
    assert.throws(() => enforceWorker(root, writeTo(root, '.icm/x/run.json')), /isolat|strict/i);
    assert.throws(() => enforceWorker(root, writeTo(root, '.icm/x/01_a/CONTEXT.md', 'Edit')), /isolat|strict/i);
    assert.doesNotThrow(() => enforceWorker(root, ev(root, 'Read', { file_path: 'src/a.js' })));
  } finally {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
});

const brief = ({ icm = '\nICM_RUN: .icm/nuovo/run.json', constraints = 'CAPABILITY: icm\nROUTING: catena-architettura' } = {}) =>
  'OBIETTIVO: scrivi la catena ICM\nINPUT: nessuno\nECC_QUERY: zzqq wwvv\nECC_TOOLS: []' + icm +
  '\nFATTI: nuovo run da creare\nVINCOLI: solo manifest e contratti\n' + constraints + '\nUSCITA: elenco fasi\nVERIFICA: status del run e fermati';
const agentEvent = (type, prompt) => ({ tool_name: 'Agent', session_id: 's-architect', tool_input: { subagent_type: type, prompt } });

test('(e) validatore: architetto-icm con ICM_RUN sotto .icm anche se run.json non esiste', t => {
  policyHost(t);
  const root = project();
  assert.doesNotThrow(() => validate(agentEvent(ARCHITECT_PROFILE, brief()), root));
});

test('(e) validatore: registra il run del brief per le scritture', t => {
  policyHost(t);
  const root = project();
  gitInit(root);
  assert.throws(() => enforceWorker(root, writeTo(root, '.icm/nuovo/run.json')), /run del brief|registrat/i);
  validate(agentEvent(ARCHITECT_PROFILE, brief()), root);
  assert.doesNotThrow(() => enforceWorker(root, writeTo(root, '.icm/nuovo/run.json')));
  assert.throws(() => enforceWorker(root, writeTo(root, '.icm/altro/run.json')), /run del brief|registrat/i);
});

test('(e) validatore: ICM_RUN obbligatorio, sotto .icm e che termina con run.json', t => {
  policyHost(t);
  const root = project();
  for (const icm of ['', '\nICM_RUN: src/run.json', '\nICM_RUN: .icm/x/manifest.json', '\nICM_RUN: ../.icm/x/run.json', '\nICM_RUN: .icm/../src/run.json']) {
    assert.throws(() => validate(agentEvent(ARCHITECT_PROFILE, brief({ icm })), root), undefined, icm || 'senza ICM_RUN');
  }
});

test('(e) validatore: ICM_STAGE e REVIEW_ID vietati, CAPABILITY: icm obbligatoria', t => {
  policyHost(t);
  const root = project();
  assert.throws(() => validate(agentEvent(ARCHITECT_PROFILE, brief({ icm: '\nICM_RUN: .icm/x/run.json\nICM_STAGE: a' })), root));
  assert.throws(() => validate(agentEvent(ARCHITECT_PROFILE, brief({ constraints: 'CAPABILITY: icm\nREVIEW_ID: 5b29e0d9-58c8-464f-9b32-98b1f8aaeb2f\nROUTING: catena-architettura' })), root));
  assert.throws(() => validate(agentEvent(ARCHITECT_PROFILE, brief({ constraints: 'ROUTING: catena-architettura' })), root));
  assert.throws(() => validate(agentEvent(ARCHITECT_PROFILE, brief({ constraints: 'CAPABILITY: write\nROUTING: catena-architettura' })), root));
});

test('(e) validatore: CAPABILITY: icm rifiutata per gli altri profili', t => {
  policyHost(t);
  const root = project();
  for (const type of ['ricerca-haiku', 'decisione-opus', 'implementazione-sonnet', 'catena-icm']) {
    const routing = type === 'catena-icm' ? 'catena' : type.startsWith('ricerca') ? 'ricerca' : type.startsWith('decisione') ? 'decisione' : 'sviluppo';
    const icm = type === 'catena-icm' ? '\nICM_RUN: .icm/x/run.json' : '';
    assert.throws(() => validate(agentEvent(type, brief({ icm, constraints: 'CAPABILITY: icm\nROUTING: ' + routing })), root), undefined, type);
  }
});

test('(f) policy: classe catena-architettura con profilo Opus, classe catena invariata', () => {
  const policy = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  const cls = policy.classes['catena-architettura'];
  assert.ok(cls, 'classe catena-architettura mancante');
  assert.equal(cls.maxModel, 'opus');
  assert.ok(cls.preferred.includes('architetto-icm'));
  assert.deepEqual(policy.classes.catena.preferred, ['catena-icm']);
  assert.equal(policy.classes.catena.maxModel, 'haiku');
  const lower = k => String(k).toLowerCase();
  for (const kw of cls.keywords.map(lower)) {
    for (const own of policy.classes.catena.keywords.map(lower)) assert.ok(!kw.includes(own) && !own.includes(kw), `parola chiave in conflitto: "${kw}" / "${own}"`);
  }
});

test('(f) routing: la classe nuova accetta il profilo Opus, la classe catena no', () => {
  const root = project();
  const policy = policyRules.load(root, {});
  const parsed = cls => ({ constraints: { ROUTING: cls, CAPABILITY: 'icm' }, meta: { ICM_RUN: '.icm/x/run.json' }, stage: null, run: null, plan: null, activeRuns: [] });
  const event = agentEvent(ARCHITECT_PROFILE, brief());
  assert.doesNotThrow(() => policyRules.checkRouting(policy, root, event, parsed('catena-architettura'), {}));
  assert.throws(() => policyRules.checkRouting(policy, root, event, parsed('catena'), {}), /opus|tetto/i);
});

test('guard reale nega scrittura e shell dell’architetto senza host attendibile', () => {
  const root = gitRoot();
  register(root, 'x');
  for (const evnt of [writeTo(root, '.icm/x/run.json'), bash(root, 'node .claude/routing/icm.cjs status .icm/x/run.json')])
    assert.throws(() => enforceWorker(root, evnt), { code: 'FV_WRITE_HOST_UNTRUSTED' });
  assert.equal(fs.existsSync(path.join(root, '.icm/x/run.json')), false);
});
