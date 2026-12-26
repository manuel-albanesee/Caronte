'use strict';
// Generatore della prova di equivalenza di delivery.cjs (enforceWorker e review).
// Uso: node delivery-golden-generate.cjs --kit <dir> --out <file>
// evaluate(kitDir, row) e comune a generatore e test: carica delivery.cjs dal kit indicato, usa un solo repository Git
// temporaneo per tutte le righe e restituisce esito, messaggio, active.json e review.json normalizzati.
// Non coperti: i rami con piano isolato (copia candidata, remove isolato, reviewIsolated); li copre tests/isolation-candidate.test.cjs.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SESSION = 's1';
const PROFILE = 'implementazione-haiku';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

// ---- Matrice enforceWorker ----
const edit = (tool, input) => ({ tool, input, kind: 'edit' });
const shell = (tool, command, extra = {}) => ({ tool, input: { command, ...(extra.input || {}) }, cwd: extra.cwd, kind: 'shell', command });
const VARIANTS = {
  'write-in': edit('Write', { file_path: 'a.txt' }),
  'write-out': edit('Write', { file_path: 'c.txt' }),
  'write-missing': edit('Write', {}),
  'write-notebook': edit('Write', { notebook_path: 'a.txt' }),
  'edit-in': edit('Edit', { file_path: 'a.txt' }),
  'edit-out': edit('Edit', { file_path: 'c.txt' }),
  'nbedit-in': edit('NotebookEdit', { notebook_path: 'a.txt' }),
  'nbedit-missing': edit('NotebookEdit', {}),
  'multiedit-in': edit('MultiEdit', { file_path: 'a.txt' }),
  'bash-check': shell('Bash', 'CHECK'),
  'bash-check-bg': shell('Bash', 'CHECK', { input: { run_in_background: true } }),
  'bash-check-subdir': shell('Bash', 'CHECK', { cwd: 'sub' }),
  'bash-remove': shell('Bash', 'REMOVE'),
  'bash-other': shell('Bash', 'npm test'),
  'powershell-other': shell('PowerShell', 'Get-ChildItem'),
  'read': { tool: 'Read', input: { file_path: 'a.txt' } },
  'read-secret': { tool: 'Read', input: { file_path: '.env' } },
  'read-git': { tool: 'Read', input: { file_path: '.git/config' } },
  'grep-glob-git': { tool: 'Grep', input: { pattern: 'x', glob: '.git/*' } },
  'monitor': { tool: 'Monitor', input: { command: 'tail -f x' } },
  'skill': { tool: 'Skill', input: { skill: 'x' } },
  'mcp-xy': { tool: 'mcp__x__y', input: {} },
  'mcp-fsr': { tool: 'mcp__fsr__search_capabilities', input: {} },
  'mcp-fsr-write': { tool: 'mcp__fsr__altro', input: {} },
  'webfetch': { tool: 'WebFetch', input: { url: 'https://example.invalid' } },
  'websearch': { tool: 'WebSearch', input: { query: 'x' } },
  'ptc-run': { tool: 'mcp__ptc__ptc_run', input: { plan: { calls: [] } } },
  'ptc-validate': { tool: 'mcp__ptc__ptc_validate', input: { plan: { calls: [] } } },
  'ptc-altro': { tool: 'mcp__ptc__altro', input: {} },
  'icm-write': edit('Write', { file_path: '.icm/x/run.json' }),
  'icm-write-out': edit('Write', { file_path: 'src/x.js' }),
  'icm-bash-status': shell('Bash', 'node .claude/routing/icm.cjs status .icm/x/run.json'),
  'icm-bash-check': shell('Bash', 'node .claude/routing/icm.cjs check .icm/x/run.json'),
  'icm-bash-altro': shell('Bash', 'node .claude/routing/icm.cjs altro .icm/x/run.json'),
};
const EDIT_BASH = ['write-in', 'write-out', 'write-missing', 'write-notebook', 'edit-in', 'edit-out', 'nbedit-in', 'nbedit-missing', 'multiedit-in',
  'bash-check', 'bash-check-bg', 'bash-check-subdir', 'bash-remove', 'bash-other', 'powershell-other'];
const OTHER = Object.keys(VARIANTS).filter(v => !EDIT_BASH.includes(v));
const ALL = [...EDIT_BASH, ...OTHER];
const GRANTS_FULL = ['none', 'open', 'self', 'other-agent', 'other-session', 'open-notests'];
const GRANTS_MID = ['none', 'open', 'self'];
// agente -> { grants per varianti di modifica o shell, modi }
const AGENTS = {
  [PROFILE]: { grants: GRANTS_FULL, modes: ['base', 'ecc', 'strict'] },
  'foo-estraneo': { grants: GRANTS_MID, modes: ['base', 'ecc'] },
  'general-purpose': { grants: ['none'], modes: ['base'] },
  'ecc-tdd-guide': { grants: ['none', 'self'], modes: ['base', 'ecc'] },
  'ricerca-haiku': { grants: ['none'], modes: ['base', 'strict'] },
  'catena-icm': { grants: ['none'], modes: ['base', 'strict'] },
  'architetto-icm': { grants: ['none'], modes: ['base', 'strict'] },
  'ricerca-web-haiku': { grants: ['none'], modes: ['base', 'strict'] },
};
const ROWS = [];
for (const [agent, def] of Object.entries(AGENTS)) {
  for (const variant of ALL) {
    const grants = EDIT_BASH.includes(variant) ? def.grants : ['none'];
    const modes = EDIT_BASH.includes(variant) ? def.modes : def.modes.filter(m => m !== 'ecc' || (agent === PROFILE && variant.startsWith('ptc')));
    const FULL_SET = ['write-in', 'write-missing', 'edit-out', 'bash-check', 'bash-remove', 'bash-other'];
    for (const mode of modes) for (const grant of grants.filter(g => ['none', 'open', 'self'].includes(g) || (mode === 'base' && FULL_SET.includes(variant)))) ROWS.push({ id: `E:${agent}:${variant}:${mode}:${grant}`, tipo: 'enforce', agent, variant, mode, grant });
  }
}
for (const grant of ['bad-id', 'missing-plan']) for (const mode of ['base', 'strict']) {
  ROWS.push({ id: `E:${PROFILE}:write-in:${mode}:${grant}`, tipo: 'enforce', agent: PROFILE, variant: 'write-in', mode, grant });
}
for (const variant of ['write-in', 'bash-check', 'read', 'ptc-run']) {
  ROWS.push({ id: `E:senza-agent:${variant}:base:none`, tipo: 'enforce', agent: null, variant, mode: 'base', grant: 'none' });
}

// ---- Matrice review ----
const CRITERIA = [{ id: 'c1', description: 'primo' }, { id: 'c2', description: 'secondo' }];
const reviewCase = (nome, o) => ROWS.push({ id: 'R:' + nome, tipo: 'review', tests: true, criteria: false, receipt: 'none', handoff: 'none', change: false, grant: 'self', ...o });
reviewCase('senza-test', { tests: false });
reviewCase('senza-test:con-ricevuta', { tests: false, receipt: 'pass' });
reviewCase('senza-test:diff', { tests: false, change: true });
reviewCase('test-assenti', {});
reviewCase('test-assenti:diff', { change: true });
reviewCase('pass', { receipt: 'pass' });
reviewCase('pass:diff', { receipt: 'pass', change: true });
reviewCase('pass:senza-risultati', { receipt: 'pass-vuoto' });
reviewCase('fail', { receipt: 'fail' });
reviewCase('fail:evidenze', { receipt: 'fail-evidenze', change: true });
reviewCase('obsoleti', { receipt: 'obsolete' });
reviewCase('obsoleti:diff', { receipt: 'obsolete', change: true });
reviewCase('pass:senza-grant', { receipt: 'pass', change: true, grant: 'none' });
reviewCase('pass:grant-altro-id', { receipt: 'pass', change: true, grant: 'other-id' });
reviewCase('pass:grant-altra-sessione', { receipt: 'pass', change: true, grant: 'other-session' });
reviewCase('pass:grant-con-agente', { receipt: 'pass', change: true, grant: 'self-agent' });
reviewCase('diff-vuoto:grant', { receipt: 'pass', change: false });
const withCriteria = (nome, o) => reviewCase('criteri:' + nome, { criteria: true, ...o });
withCriteria('handoff-mancante:pass', { receipt: 'pass' });
withCriteria('handoff-mancante:test-assenti', {});
withCriteria('handoff-mancante:fail', { receipt: 'fail' });
withCriteria('handoff-mancante:obsoleti', { receipt: 'obsolete' });
withCriteria('handoff-mancante:senza-test', { tests: false });
withCriteria('soddisfatti:pass', { receipt: 'pass', handoff: 'met', change: true });
withCriteria('soddisfatti:test-assenti', { handoff: 'met' });
withCriteria('soddisfatti:fail', { receipt: 'fail', handoff: 'met' });
withCriteria('soddisfatti:obsoleti', { receipt: 'obsolete', handoff: 'met' });
withCriteria('soddisfatti:senza-test', { tests: false, handoff: 'met' });
withCriteria('non-soddisfatti:pass', { receipt: 'pass', handoff: 'unmet' });
withCriteria('non-soddisfatti:senza-test', { tests: false, handoff: 'unmet' });
withCriteria('non-soddisfatti:fail', { receipt: 'fail', handoff: 'unmet' });
withCriteria('non-soddisfatti:test-assenti', { handoff: 'unmet' });
withCriteria('vincolo-aperto:pass', { receipt: 'pass', handoff: 'open-constraint' });
withCriteria('non-verificato:pass', { receipt: 'pass', handoff: 'unverified' });
withCriteria('parziale:pass', { receipt: 'pass', handoff: 'partial' });
withCriteria('parziale-con-voci-non-valide:pass', { receipt: 'pass', handoff: 'partial-invalid' });
withCriteria('handoff-illeggibile:pass', { receipt: 'pass', handoff: 'malformed' });
withCriteria('handoff-senza-array:pass', { receipt: 'pass', handoff: 'not-array' });
reviewCase('id-non-valido', { tipo: 'review', special: 'bad-id' });
reviewCase('piano-inesistente', { tipo: 'review', special: 'missing-plan' });

// ---- Valutazione ----
// Su Windows Git non apre os.devNull (\\.\nul): serve NUL.
const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : os.devNull;
const contexts = new Map();

function runGit(root, args, env = process.env) {
  const r = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}
function inputsTree(root, inputs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-index-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
    runGit(root, ['read-tree', '--empty'], env);
    runGit(root, ['add', '-f', '--', ...inputs], env);
    return runGit(root, ['write-tree'], env);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function context(kitDir) {
  const key = fs.realpathSync.native(kitDir);
  if (contexts.has(key)) return contexts.get(key);
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-delivery-golden-')));
  const saved = { ...process.env };
  const root = path.join(tmp, 'progetto');
  fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
  const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_CONFIG_NOSYSTEM: '1' };
  runGit(root, ['init', '-q'], gitEnv);
  for (const [name, text] of Object.entries({ 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': 'c\n', 't.test.cjs': '// test\n' })) fs.writeFileSync(path.join(root, name), text);
  for (const k of Object.keys(process.env)) if (k.startsWith('CARONTE_') || k.startsWith('CLAUDE_')) delete process.env[k];
  Object.assign(process.env, { CLAUDE_CONFIG_DIR: path.join(tmp, 'config'), CLAUDE_PROJECT_DIR: root, GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_CONFIG_NOSYSTEM: '1' });
  const delivery = require(path.join(key, '.claude', 'routing', 'delivery.cjs'));
  const base = process.env;
  const ctx = { key, tmp, root, saved, delivery, base, ids: new Map(), plans: {} };
  contexts.set(key, ctx);
  const test = { runner: 'node', file: 't.test.cjs', because: 'prova' };
  ctx.plans.tests = mkPlan(ctx, { profile: PROFILE, files: ['a.txt'], tests: [test] }, 'P1');
  ctx.plans.notests = mkPlan(ctx, { profile: PROFILE, files: ['a.txt'], tests: [], noTestsReason: 'fixture' }, 'P2');
  return ctx;
}
function mkPlan(ctx, spec, label) {
  const result = ctx.delivery.plan(ctx.root, spec);
  ctx.ids.set(result.id, label);
  return result.id;
}
function stateDir(ctx) { return path.join(ctx.root, '.git', 'claude-routing-work'); }
function activeFile(ctx) { return path.join(stateDir(ctx), 'active.json'); }
function readActive(ctx) {
  // active.json v2 porta anche generazione, revisione e digest: il golden confronta solo la forma storica {id, session, agent}.
  try {
    const { id, session, agent } = JSON.parse(fs.readFileSync(activeFile(ctx), 'utf8'));
    return agent === undefined ? { id, session } : { id, session, agent };
  } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
function normalizer(ctx) {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const variants = base => [...new Set([base, base.split(path.sep).join('/'), base.replace(/\\/g, '\\\\'), base.replace(/\\/g, '/')])].sort((x, y) => y.length - x.length);
  const paths = [[ctx.root, '<root>'], [ctx.tmp, '<tmp>']].flatMap(([p, label]) => variants(p).map(v => [v, label]));
  return value => {
    let text = JSON.stringify(value === undefined ? null : value);
    for (const [v, label] of paths) text = text.replace(new RegExp(esc(v), 'g'), label);
    for (const [id, label] of ctx.ids) text = text.split(id).join('<' + label + '>');
    text = text.replace(/\\\\/g, '/').replace(/<(root|tmp)>(?:\\\\|\\)/g, '<$1>/');
    text = text.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, '<date>');
    text = text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<id>');
    return JSON.parse(text);
  };
}
function setMode(ctx, mode) {
  const env = process.env;
  for (const k of ['CARONTE_ECC_FULL', 'CARONTE_ISOLATION', 'CARONTE_ISOLATION_BACKEND', 'CARONTE_ISOLATION_MODULE', 'CARONTE_ISOLATION_MODULE_SHA256']) delete env[k];
  if (mode === 'ecc') env.CARONTE_ECC_FULL = '1';
  if (mode === 'strict') {
    const { moduleDigest } = require(path.join(ctx.key, '.claude', 'routing', 'isolation-guard.cjs'));
    Object.assign(env, {
      CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
      CARONTE_ISOLATION_MODULE: path.join(ctx.key, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(ctx.key),
    });
  }
}
function writeGrant(ctx, grant) {
  fs.rmSync(activeFile(ctx), { force: true });
  const id = ctx.plans.tests;
  const data = {
    open: { id, session: SESSION }, self: { id, session: SESSION, agent: 'w1' }, 'other-agent': { id, session: SESSION, agent: 'w2' },
    'other-session': { id, session: 's2' }, 'open-notests': { id: ctx.plans.notests, session: SESSION },
    'bad-id': { id: 'non-valido', session: SESSION }, 'missing-plan': { id: UNKNOWN_ID, session: SESSION },
  }[grant];
  if (data) fs.writeFileSync(activeFile(ctx), JSON.stringify(data));
}
function enforceEvent(ctx, row) {
  const v = VARIANTS[row.variant];
  const command = v.command === 'CHECK' ? 'node .claude/routing/delivery.cjs check ' + ctx.plans.tests
    : v.command === 'REMOVE' ? 'node .claude/routing/delivery.cjs remove ' + ctx.plans.tests + ' a.txt' : v.command;
  const event = { hook_event_name: 'PreToolUse', session_id: SESSION, cwd: v.cwd ? path.join(ctx.root, v.cwd) : ctx.root, tool_name: v.tool, tool_input: command ? { ...v.input, command } : v.input };
  if (row.agent) Object.assign(event, { agent_id: 'w1', agent_type: row.agent });
  return event;
}
function message(error) { return String(error?.message ?? error).replace(/\s+/g, ' '); }
function evaluateEnforce(ctx, row, norm) {
  setMode(ctx, row.mode);
  writeGrant(ctx, row.grant);
  let esito = 'allow', messaggio = '';
  try { ctx.delivery.enforceWorker(ctx.root, enforceEvent(ctx, row)); } catch (error) { esito = 'deny'; messaggio = message(error); }
  return norm({ esito, messaggio, active: readActive(ctx) });
}

function receiptFor(ctx, id, kind) {
  const plan = JSON.parse(fs.readFileSync(path.join(stateDir(ctx), id, 'plan.json'), 'utf8'));
  const tree = kind === 'obsolete' ? 'obsoleto' : inputsTree(ctx.root, plan.inputs);
  const results = {
    pass: [{ runner: 'node', file: 't.test.cjs', exitCode: 0, log: 'log-pass' }],
    fail: [{ runner: 'node', file: 't.test.cjs', exitCode: 1, log: 'log-fail' }],
    obsolete: [{ runner: 'node', file: 't.test.cjs', exitCode: 0, log: 'log-pass' }],
    'fail-evidenze': [
      { runner: 'node', file: 't.test.cjs', selector: 'caso', simulated: true, exitCode: null, error: 'boom', log: 'l1' },
      { runner: 'node', file: 'u.test.cjs', exitCode: 2, log: 'l2' },
      { runner: 'node', file: 'v.test.cjs', exitCode: 0, error: 'segnalato', log: 'l3' }],
  }[kind];
  return { ok: !['fail', 'fail-evidenze'].includes(kind), tree, ...(results ? { results } : {}) };
}
function handoffFor(ctx, id, kind) {
  const file = path.join(stateDir(ctx), id, 'worker-handoff.json');
  const outcome = o => ({ outcome: o, evidence: 'prova', openConstraint: null });
  const full = o => CRITERIA.map(c => ({ id: c.id, ...outcome(o) }));
  if (kind === 'met') ctx.delivery.handoff(ctx.root, id, { criteria: full('soddisfatto') });
  else if (kind === 'unmet') ctx.delivery.handoff(ctx.root, id, { criteria: [{ id: 'c1', ...outcome('soddisfatto') }, { id: 'c2', ...outcome('non soddisfatto') }] });
  else if (kind === 'unverified') ctx.delivery.handoff(ctx.root, id, { criteria: full('non verificato') });
  else if (kind === 'open-constraint') ctx.delivery.handoff(ctx.root, id, { criteria: [{ id: 'c1', ...outcome('soddisfatto') }, { id: 'c2', outcome: 'soddisfatto', evidence: 'prova', openConstraint: 'resta aperto' }] });
  else if (kind === 'partial') fs.writeFileSync(file, JSON.stringify({ criteria: [{ id: 'c1', ...outcome('soddisfatto') }] }));
  else if (kind === 'partial-invalid') fs.writeFileSync(file, JSON.stringify({ criteria: [null, { id: 7 }, { id: 'c2', ...outcome('soddisfatto') }, { id: 'ignoto', ...outcome('soddisfatto') }] }));
  else if (kind === 'malformed') fs.writeFileSync(file, '{');
  else if (kind === 'not-array') fs.writeFileSync(file, JSON.stringify({ criteria: {} }));
}
function evaluateReview(ctx, row, norm) {
  setMode(ctx, 'base');
  fs.rmSync(activeFile(ctx), { force: true });
  let id;
  if (row.special === 'bad-id') id = 'non-valido';
  else if (row.special === 'missing-plan') id = UNKNOWN_ID;
  else {
    const spec = { profile: PROFILE, files: ['a.txt'], tests: row.tests ? [{ runner: 'node', file: 't.test.cjs', because: 'prova' }] : [], ...(row.tests ? {} : { noTestsReason: 'fixture' }), ...(row.criteria ? { criteria: CRITERIA } : {}) };
    id = mkPlan(ctx, spec, 'R');
  }
  const dir = path.join(stateDir(ctx), id);
  const aFile = path.join(ctx.root, 'a.txt');
  try {
    if (row.receipt !== 'none') {
      const report = row.receipt === 'pass-vuoto' ? { ok: true, tree: inputsTree(ctx.root, ['a.txt', 't.test.cjs']) } : receiptFor(ctx, id, row.receipt);
      fs.writeFileSync(path.join(dir, 'test.json'), JSON.stringify(report));
    }
    if (row.handoff !== 'none') handoffFor(ctx, id, row.handoff);
    if (row.change) fs.writeFileSync(aFile, 'a\nmodificato\n');
    // Il receipt di tipo pass nasce prima della modifica di a.txt: si ricalcola con lo stato corrente.
    if (row.change && ['pass', 'pass-vuoto'].includes(row.receipt)) {
      const report = JSON.parse(fs.readFileSync(path.join(dir, 'test.json'), 'utf8'));
      report.tree = inputsTree(ctx.root, ['a.txt', 't.test.cjs']);
      fs.writeFileSync(path.join(dir, 'test.json'), JSON.stringify(report));
    }
    const grants = { self: { id, session: SESSION }, 'self-agent': { id, session: SESSION, agent: 'w1' }, 'other-id': { id: ctx.plans.tests, session: SESSION }, 'other-session': { id, session: 's2' } };
    if (grants[row.grant]) fs.writeFileSync(activeFile(ctx), JSON.stringify(grants[row.grant]));
    let esito = 'ok', messaggio = '', risultato = null;
    try { risultato = ctx.delivery.review(ctx.root, id); } catch (error) { esito = 'errore'; messaggio = message(error); }
    const out = { esito, messaggio, active: readActive(ctx), ritorno: norm(risultato) };
    const file = path.join(dir, 'review.json');
    out.review = fs.existsSync(file) ? norm(JSON.parse(fs.readFileSync(file, 'utf8'))) : null;
    out.ritornoUgualeAFile = out.review === null ? risultato === null : JSON.stringify(out.review) === JSON.stringify(out.ritorno);
    const patch = path.join(dir, 'review.diff');
    out.patch = fs.existsSync(patch) ? norm(fs.readFileSync(patch, 'utf8')) : null;
    return norm(out);
  } finally {
    fs.writeFileSync(aFile, 'a\n');
    fs.rmSync(activeFile(ctx), { force: true });
    fs.rmSync(dir, { recursive: true, force: true });
    ctx.ids.delete(id);
  }
}
function evaluate(kitDir, row) {
  const ctx = context(kitDir);
  const norm = normalizer(ctx);
  return row.tipo === 'enforce' ? evaluateEnforce(ctx, row, norm) : evaluateReview(ctx, row, norm);
}
function close() {
  for (const ctx of contexts.values()) {
    for (const k of Object.keys(process.env)) delete process.env[k];
    Object.assign(process.env, ctx.saved);
    fs.rmSync(ctx.tmp, { recursive: true, force: true });
  }
  contexts.clear();
}
function generate(kitDir) {
  try { return { righe: ROWS.map(row => ({ id: row.id, ...evaluate(kitDir, row) })) }; } finally { close(); }
}
module.exports = { ROWS, evaluate, close, generate };
if (require.main === module) {
  const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const kit = arg('--kit'), out = arg('--out');
  if (!kit || !out) { console.error('Uso: --kit <dir> --out <file>'); process.exit(2); }
  fs.writeFileSync(out, JSON.stringify(generate(path.resolve(kit)), null, 1) + '\n');
}
