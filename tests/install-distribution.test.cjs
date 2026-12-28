'use strict';
// Kit installato in un progetto consumatore: installazione, ripristino (T19), guasti (T21) e scenario completo A, B, C (T22).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeIndex } = require('./helpers/fsr-index.cjs');

for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_') || key === 'CLAUDE_PROJECT_DIR') delete process.env[key];
const KIT = path.resolve(__dirname, '..');
const TOP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-dist-')));
const INDEX = makeIndex();
process.env.CLAUDE_CONFIG_DIR = path.join(TOP, 'config');
test.after(() => { for (const dir of [TOP, INDEX]) fs.rmSync(dir, { recursive: true, force: true }); });
const { install, kitAsset } = require('../install.cjs');
const rollbackModule = require('../rollback.cjs');
const { planFormal, setupFormal } = require('../formal-setup.cjs');
const formalTools = require('../tools/formal-tools/formal-tools.cjs');
const { runKey } = require('../.claude/routing/formal/budget.cjs');

const BACKUPS = '.claude-routing-backups';
const GIT_ENV = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1' };
const folder = name => fs.mkdtempSync(path.join(TOP, name + '-'));
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const readJson = (root, rel) => JSON.parse(read(root, rel));
const write = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
function git(root, ...args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...GIT_ENV }, windowsHide: true });
  assert.equal(r.status, 0, 'git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}
// Tutti i file del progetto, esclusi backup, stato Git e dati locali di Caronte: percorso e contenuto.
function tree(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap(entry => {
    const child = rel ? rel + '/' + entry.name : entry.name;
    if (['.git', '.caronte', BACKUPS].includes(entry.name)) return [];
    return entry.isDirectory() ? tree(root, child) : [[child, fs.readFileSync(path.join(root, child)).toString('base64')]];
  }).sort(([a], [b]) => (a < b ? -1 : 1));
}
const setup = root => install(root, false, null, true);
const backups = root => fs.readdirSync(path.join(root, BACKUPS)).sort();
const refused = (root, options) => rollbackModule.rollback(root, options).refused?.code;

// ---------------------------------------------------------------- T19 installazione e ripristino
test('F09 T19: strumenti formali nel progetto consumatore, modelli di sviluppo no; seconda installazione senza modifiche', () => {
  const root = folder('due-volte');
  setup(root);
  for (const rel of ['tools/formal-tools/formal-tools.cjs', 'tools/formal-tools/zip.cjs', 'docs/Caronte_Formale.md', '.claude/routing/formal/planner.cjs']) {
    assert.equal(read(root, rel), read(KIT, rel), rel);
  }
  assert.equal(fs.existsSync(path.join(root, 'formal')), false);
  assert.equal(kitAsset('formal/gate.cjs'), false);
  const before = tree(root), saved = backups(root);
  setup(root);
  assert.deepEqual(tree(root), before);
  assert.deepEqual(backups(root), saved);
});

test('F09 T19: aggiornamento da una versione precedente: hook personali, server, file locali e PTC spenta restano', () => {
  const root = folder('aggiorna');
  const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'node mio-hook.cjs' }] };
  write(root, '.claude/settings.json', JSON.stringify({ hooks: { PreToolUse: [mine] }, permissions: { deny: ['Read(./privato/**)'] } }));
  write(root, '.mcp.json', JSON.stringify({ mcpServers: { altro: { command: 'x' } } }));
  write(root, '.claude/formal.local.json', '{"schemaVersion":1}');
  write(root, 'CLAUDE.md', 'Regole del progetto.\n');
  process.env.CARONTE_PTC_MCP = 'off';
  try { setup(root); setup(root); } finally { delete process.env.CARONTE_PTC_MCP; }
  const settings = readJson(root, '.claude/settings.json');
  assert.equal(settings.hooks.PreToolUse.filter(item => JSON.stringify(item) === JSON.stringify(mine)).length, 1);
  assert.ok(settings.permissions.deny.includes('Read(./privato/**)'));
  const commands = Object.values(settings.hooks).flat().flatMap(item => item.hooks.map(hook => (item.matcher ?? '') + hook.command));
  assert.equal(new Set(commands).size, commands.length, 'nessun hook doppio');
  assert.deepEqual(Object.keys(readJson(root, '.mcp.json').mcpServers), ['altro']);
  assert.equal(read(root, '.claude/formal.local.json'), '{"schemaVersion":1}');
  assert.ok(read(root, 'CLAUDE.md').startsWith('Regole del progetto.\n'));
});

test('F09 T19: caronte rollback riporta il progetto a prima e si può ripetere', () => {
  const root = folder('ripristino');
  write(root, 'CLAUDE.md', 'Regole del progetto.\n');
  write(root, 'src/a.js', 'a\n');
  const before = tree(root);
  setup(root);
  const dry = rollbackModule.rollback(root, { dry: true });
  assert.ok(dry.actions.some(({ path: rel, op }) => rel === 'CLAUDE.md' && op === 'restore'));
  assert.ok(dry.actions.some(({ path: rel, op }) => rel === '.claude/routing/icm.cjs' && op === 'remove'));
  assert.equal(dry.applied, undefined);
  assert.notDeepEqual(tree(root), before);
  const run = spawnSync(process.execPath, [path.join(KIT, 'caronte.cjs'), 'rollback'], { cwd: root, encoding: 'utf8', env: process.env });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^Ripristinati \d+ file dal backup /);
  assert.match(run.stdout, / {2}ripristinato CLAUDE\.md\n/);
  assert.match(run.stdout, / {2}rimosso \.claude\/routing\/icm\.cjs\n/);
  assert.deepEqual(tree(root), before);
  const again = rollbackModule.rollback(root);
  assert.deepEqual(again.actions, []);
  assert.match(rollbackModule.describe(again), /^Già ripristinato/);
  setup(root);
  assert.equal(read(root, '.claude/routing/icm.cjs'), read(KIT, '.claude/routing/icm.cjs'));
});

test('F09 T19: il ripristino rifiuta prima di scrivere: nessun backup, nome, formato vecchio, file cambiato, delega aperta', () => {
  const root = folder('rifiuti');
  git(root, 'init', '-q');
  assert.equal(refused(root), 'ROLLBACK_NONE');
  setup(root);
  for (const backup of ['../x', '..', 'a/b', '']) assert.equal(refused(root, { backup }), 'ROLLBACK_PATH', backup);
  assert.equal(refused(root, { backup: 'assente' }), 'ROLLBACK_NONE');
  write(root, BACKUPS + '/2020-vecchio/manifest.json', JSON.stringify([{ path: 'CLAUDE.md', existed: false }]));
  assert.equal(refused(root, { backup: '2020-vecchio' }), 'ROLLBACK_LEGACY');
  const icm = read(root, '.claude/routing/icm.cjs');
  write(root, '.claude/routing/icm.cjs', icm + '// mia modifica\n');
  const before = tree(root), change = rollbackModule.rollback(root);
  assert.deepEqual([change.refused.code, change.refused.files], ['ROLLBACK_CHANGED', ['.claude/routing/icm.cjs']]);
  assert.match(rollbackModule.describe(change), /^ROLLBACK_CHANGED: .*icm\.cjs\.$/);
  assert.deepEqual(tree(root), before);
  write(root, '.claude/routing/icm.cjs', icm);
  const work = path.join(git(root, 'rev-parse', '--absolute-git-dir'), 'claude-routing-work');
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, 'active.json'), JSON.stringify({ id: '0d9f1d0e-6b0a-4f5e-9d3c-1c2b3a4d5e6f', session: 's1' }));
  assert.equal(refused(root), 'ROLLBACK_ACTIVE');
  fs.rmSync(path.join(work, 'active.json'));
  assert.equal(rollbackModule.rollback(root).applied, true);
});

test('F09 T19: rollback dalla riga di comando: uso errato 2, rifiuto 1, prova a vuoto 0', () => {
  const root = folder('cli'), out = [], err = [];
  const main = (...args) => rollbackModule.main(args, { root, out: text => out.push(text), err: text => err.push(text) });
  assert.equal(main('--forza'), 2);
  assert.equal(main('a', 'b'), 2);
  assert.match(err[0], /^Uso: caronte rollback/);
  assert.equal(main(), 1);
  assert.match(err.at(-1), /^ROLLBACK_NONE: /);
  setup(root);
  const before = tree(root);
  assert.equal(main('2020-assente'), 1);
  assert.match(err.at(-1), /^ROLLBACK_NONE: /);
  assert.equal(main('--dry-run'), 0);
  assert.match(out[0], /^Da ripristinare: \d+ file/);
  assert.equal(main(backups(root)[0], '--dry-run'), 0);
  assert.deepEqual(tree(root), before);
});

test('F09 T19: se nel backup manca un file da ripristinare non viene scritto nulla', () => {
  const root = folder('incompleto');
  write(root, 'CLAUDE.md', 'Regole del progetto.\n');
  setup(root);
  fs.rmSync(path.join(root, BACKUPS, backups(root)[0], 'CLAUDE.md'));
  const before = tree(root);
  assert.throws(() => rollbackModule.rollback(root), /CLAUDE\.md/);
  assert.deepEqual(tree(root), before);
});

test('F09 T19: senza nome vale l\'ultimo backup con impronte; un manifest solo vecchio va ripristinato a mano', () => {
  const root = folder('scelta');
  write(root, BACKUPS + '/2020-vecchio/manifest.json', '[]');
  write(root, BACKUPS + '/2020-senza-manifest/nota.txt', 'x');
  assert.equal(refused(root), 'ROLLBACK_LEGACY');
  write(root, BACKUPS + '/2021-nuovo/manifest.json', JSON.stringify({ version: 2, entries: [] }));
  write(root, BACKUPS + '/2022-nuovo/manifest.json', JSON.stringify({ version: 2, entries: [] }));
  write(root, BACKUPS + '/2023-vecchio/manifest.json', '[]');
  assert.equal(rollbackModule.planRollback(root).backup, '2022-nuovo');
});

test('F09 T19: TLA+ e Z3: già presenti, da scaricare, senza rete e senza Java', () => {
  const calls = [];
  const fake = ({ z3 = null, jar = null, java = 17, fails = false } = {}) => {
    const found = { z3, jar };
    return { check: () => ({ tools: { ...found, java } }), install: () => {
      calls.push('install');
      if (fails) throw Error('rete assente');
      Object.assign(found, { z3: '/z3', jar: '/tla.jar' });
    } };
  };
  const ready = { status: 'present', z3: 'present', tla: 'present', java: 'present' };
  assert.deepEqual(setupFormal({ tools: fake({ z3: '/z3', jar: '/tla.jar' }) }), ready);
  assert.deepEqual(setupFormal({ dry: true, tools: fake() }), { status: 'planned', z3: 'planned', tla: 'planned', java: 'present' });
  assert.deepEqual(calls, []);
  const steps = [];
  assert.deepEqual(setupFormal({ tools: fake({ z3: '/z3' }), progress: (...args) => steps.push(args) }), { ...ready, status: 'installed' });
  assert.deepEqual(steps.map(args => args.slice(1)), [[undefined, 'TLA+ e Z3', 0], [undefined, 'TLA+ e Z3', 100]]);
  assert.equal(setupFormal({ tools: fake() }).status, 'installed');
  const failed = setupFormal({ tools: fake({ fails: true }) });
  assert.equal(failed.status, 'unavailable');
  assert.equal(failed.error, 'TLA+ e Z3: rete assente');
  const noJava = planFormal({ tools: fake({ z3: '/z3', jar: '/tla.jar', java: null }) });
  assert.deepEqual([noJava.status, noJava.java], ['present', 'missing']);
  assert.match(noJava.warning, /Java 11/);
  const root = folder('formale');
  const real = run => planFormal({ tools: { check: () => formalTools.check({ root, run, env: {} }) } });
  const withJava = real(() => ({ status: 0, stdout: '', stderr: 'openjdk version "21.0.1" 2023-10-17' }));
  assert.equal(withJava.java, 'present');
  assert.equal(withJava.warning, undefined);
  const without = real(() => ({ status: 1, error: Error('assente'), stdout: '', stderr: '' }));
  assert.equal(without.java, 'missing');
  assert.match(without.warning, /Java 11/);
});

test('install: la stessa cartella con altre maiuscole non cambia nulla', t => {
  const root = folder('Maiuscole');
  setup(root);
  const other = path.join(path.dirname(root), path.basename(root).toUpperCase());
  if (other === root || !fs.existsSync(other)) return t.skip('file system che distingue le maiuscole');
  assert.deepEqual(install(other, true, null, true).changed, []);
});

// ---------------------------------------------------------------- progetto con tre fasi, sempre dal kit installato
const CANARY = 'CANARINO-7f3a';
const PROFILE = 'implementazione-sonnet';
const RUN = '.icm/abc/run.json';
const DOCS = '.icm/doc/run.json';
const LIMIT = 50000;
const STAGES = ['a', 'b', 'c'];
const good = name => `module.exports = () => '${name}';\n`;

function consumer(name) {
  const base = folder(name), root = path.join(base, 'progetto');
  fs.mkdirSync(root);
  git(root, 'init', '-q');
  setup(root);
  for (const id of STAGES) {
    write(root, `src/${id}.cjs`, 'module.exports = null;\n');
    write(root, `tests/${id}.test.cjs`, `require('node:test')('${id}', () => require('node:assert').equal(require('../src/${id}.cjs')(), '${id}'));\n`);
    write(root, `.icm/abc/${id}/CONTEXT.md`, 'contratto ' + id + '\n');
  }
  write(root, RUN, JSON.stringify({ version: 1, runId: 'abc-1', objective: 'scenario', stages: STAGES.map((id, i) => ({
    id, objective: 'fase ' + id, contract: `.icm/abc/${id}/CONTEXT.md`, inputs: i ? [`src/${STAGES[i - 1]}.cjs`] : [], outputs: [`src/${id}.cjs`], dependsOn: i ? [STAGES[i - 1]] : [],
    verify: { command: 'node', args: ['--test', `tests/${id}.test.cjs`] } })) }, null, 2));
  write(root, '.icm/doc/guida/CONTEXT.md', 'contratto guida\n');
  write(root, DOCS, JSON.stringify({ version: 1, runId: 'doc-1', objective: 'guida', stages: [{ id: 'guida', objective: 'scrivi la guida', contract: '.icm/doc/guida/CONTEXT.md', inputs: [], outputs: ['docs/guida.md'], dependsOn: [],
    verify: { command: 'node', args: ['-e', 'process.exit(0)'] } }] }, null, 2));
  write(root, '.gitignore', BACKUPS + '/\n.icm/**/.state-*/\n.claude/settings.local.json\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  const formal = path.join(base, 'policy.json');
  fs.writeFileSync(formal, JSON.stringify({ schemaVersion: 1, budgetMode: 'reserve', budgetLimitTokens: LIMIT, budgetSlots: 5, drainTimeoutMs: 1000 }));
  const env = { ...process.env, ...GIT_ENV, CLAUDE_PROJECT_DIR: root, CARONTE_SKILL_INDEX: INDEX, CARONTE_FORMAL_POLICY: formal, CARONTE_ISOLATION_WORK: path.join(base, 'copie') };
  delete env.NODE_TEST_CONTEXT;
  fs.mkdirSync(env.CARONTE_ISOLATION_WORK);
  require('../.claude/routing/telemetry.cjs').initialize(root);
  return { base, root, env, work: path.join(root, '.git', 'claude-routing-work'), calls: 0 };
}
// Ogni passo è un processo nuovo: niente stato in memoria tra un passo e l'altro.
function node(p, file, args = [], { input, env } = {}) {
  return spawnSync(process.execPath, [path.join(p.root, file), ...args], { cwd: p.root, input, env: { ...p.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 120000 });
}
function hook(p, name, event, env) {
  const r = node(p, '.claude/hooks/' + name + '.cjs', [], { input: JSON.stringify({ session_id: 's1', cwd: p.root, ...event }), env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}
const denial = out => (out?.hookSpecificOutput?.permissionDecision === 'deny' ? out.hookSpecificOutput.permissionDecisionReason : null);
const routing = (p, script, args, options) => node(p, `.claude/routing/${script}.cjs`, args, options);
function ok(result) {
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return JSON.parse(result.stdout);
}
const gate = (p, id) => routing(p, 'icm', ['gate', RUN, id]);
function plan(p, id, env) {
  const file = path.join(p.base, 'piano.json');
  fs.writeFileSync(file, JSON.stringify({ profile: PROFILE, files: [`src/${id}.cjs`], tests: [{ runner: 'node', file: `tests/${id}.test.cjs`, because: 'comportamento della fase' }], criteria: [{ id: 'c1', description: 'il modulo risponde' }] }));
  return ok(routing(p, 'delivery', ['plan', file], { env }));
}
function brief(p, id, review, { env } = {}) {
  const prompt = ['OBIETTIVO: scrivi src/' + id + '.cjs', 'INPUT: nessuno', 'ICM_RUN: ' + RUN, 'ICM_STAGE: ' + id, 'ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []', 'RIUSO: nessuno: nessuna funzione nuova', 'FATTI: ' + CANARY,
    'VINCOLI: solo il file del piano', 'ROUTING: sviluppo', 'CAPABILITY: write', 'REVIEW_ID: ' + review, 'USCITA: esito', 'VERIFICA: test mirato'].join('\n');
  const event = { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'delega-' + (++p.calls), tool_input: { subagent_type: PROFILE, prompt } };
  return denial(hook(p, 'validate-agent-brief', event, env));
}
let tools = 0;
const worker = (agent, tool_name, tool_input, extra = {}) => ({ hook_event_name: 'PreToolUse', agent_id: agent, agent_type: PROFILE, tool_name, tool_use_id: 'tool-' + (++tools), tool_input, ...extra });
// Permesso, scrittura del file ed evento di fine: come farebbe una sessione vera. Restituisce il diniego, se c'è.
function edit(p, agent, rel, text, { file = path.join(p.root, rel), env, ...extra } = {}) {
  const event = worker(agent, 'Write', { file_path: file, content: text }, extra), no = denial(hook(p, 'enforce-worker', event, env));
  if (no) return no;
  fs.writeFileSync(file, text);
  hook(p, 'record-telemetry', { ...event, hook_event_name: 'PostToolUse', tool_response: { ok: true } }, env);
  return null;
}
function finish(p, agent, tokens, env) {
  const file = path.join(p.base, agent + '.jsonl');
  fs.writeFileSync(file, JSON.stringify({ type: 'assistant', sessionId: 's1', uuid: 'u-' + agent, message: { id: 'm-' + agent, role: 'assistant', content: [{ type: 'text', text: CANARY }], usage: { input_tokens: tokens, output_tokens: 0, cache_creation_input_tokens: 0 } } }) + '\n');
  hook(p, 'record-telemetry', { hook_event_name: 'SubagentStop', agent_id: agent, agent_type: PROFILE, agent_transcript_path: file, transcript_path: file }, env);
}
const delivery = (p, action, id, env) => ok(routing(p, 'delivery', [action, id], { env }));
function deliver(p, id, agent, text, tokens = 100) {
  const { id: review } = plan(p, id);
  assert.equal(brief(p, id, review), null);
  assert.equal(edit(p, agent, `src/${id}.cjs`, text), null);
  finish(p, agent, tokens);
  const check = routing(p, 'delivery', ['check', review]);
  return { review, passed: check.status === 0, result: delivery(p, 'review', review) };
}
function ledger(p) {
  return JSON.parse(fs.readFileSync(path.join(p.root, '.git', 'caronte-budget', runKey('s1') + '.json'), 'utf8'));
}
const grantOf = p => ok(routing(p, 'state', ['status'])).grant;

// ---------------------------------------------------------------- T21 guasti
test('F09 T21: la telemetria che non può scrivere non cambia nessuna decisione', () => {
  const p = consumer('telemetria');
  const { id } = plan(p, 'a');
  assert.equal(brief(p, 'a', id), null);
  assert.equal(edit(p, 'w1', 'src/a.cjs', good('a')), null);
  const probe = () => ['src/a.cjs', 'src/b.cjs'].map(rel => denial(hook(p, 'enforce-worker', worker('w1', 'Write', { file_path: path.join(p.root, rel) }))));
  const healthy = probe(), dir = path.join(p.root, '.git', 'caronte-telemetry');
  assert.deepEqual(healthy.map(Boolean), [false, true]);
  assert.equal(fs.statSync(dir).isDirectory(), true);
  fs.rmSync(dir, { recursive: true });
  fs.writeFileSync(dir, 'non è una cartella');
  assert.deepEqual(probe(), healthy);
  finish(p, 'w1', 100);
  assert.equal(delivery(p, 'check', id).ok, true);
  assert.equal(delivery(p, 'review', id).checks, 'pass');
  assert.equal(grantOf(p), null);
});

test('F09 T21: disco pieno mentre nasce la delega: nessun permesso, e resta così finché una persona non riprende', () => {
  const p = consumer('disco');
  const { id } = plan(p, 'a');
  // Preload che simula ENOSPC solo per il file della delega.
  const full = path.join(p.base, 'disco-pieno.cjs');
  fs.writeFileSync(full, "const fs = require('node:fs'), open = fs.openSync;\nfs.openSync = (file, ...rest) => { if (/active\\.json\\.[^\\\\/]+\\.tmp$/.test(String(file))) throw Object.assign(Error('ENOSPC: spazio esaurito'), { code: 'ENOSPC' }); return open(file, ...rest); };\n");
  assert.match(brief(p, 'a', id, { env: { NODE_OPTIONS: '--require ' + JSON.stringify(full) } }), /ENOSPC/);
  assert.equal(grantOf(p), null);
  assert.ok(edit(p, 'w1', 'src/a.cjs', good('a')));
  assert.equal(read(p.root, 'src/a.cjs'), 'module.exports = null;\n');
  assert.equal(ledger(p).reserved, 10000, 'esito incerto: la quota resta trattenuta');
});

test('F09 T21: il testo di prompt, file e risposte non finisce nei registri', () => {
  const p = consumer('canarino');
  const { id } = plan(p, 'a');
  assert.equal(brief(p, 'a', id), null);
  assert.equal(edit(p, 'w1', 'src/a.cjs', good('a') + '// ' + CANARY + '\n'), null);
  assert.ok(edit(p, 'w1', 'src/b.cjs', CANARY));
  finish(p, 'w1', 100);
  delivery(p, 'check', id);
  delivery(p, 'review', id);
  ok(routing(p, 'icm', ['check', RUN, 'a']));
  const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
  const logs = [...files(path.join(p.root, '.git', 'caronte-telemetry')), ...files(path.join(p.root, '.git', 'caronte-budget')),
    ...['journal.jsonl', 'grant-registry.json'].map(name => path.join(p.work, name)), ...files(path.join(p.root, '.icm', 'abc', '.state-abc-1'))];
  assert.ok(logs.some(file => file.endsWith('plan-result.json')) && logs.some(file => file.includes('caronte-telemetry')));
  for (const file of logs) assert.equal(fs.readFileSync(file, 'utf8').includes(CANARY), false, file);
});

// ---------------------------------------------------------------- T22 scenario completo
// A, B, C con errore in B, correzione, revisione e riavvio a ogni passo. I passi sono test di primo livello, in ordine sullo stesso
// progetto: il gate formale riconosce soltanto i test di primo livello.
const shared = {};
const scenario = () => (shared.project ??= consumer('scenario'));
const isolated = { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_MODULE: path.join(KIT, 'isolated-delivery.cjs'),
  CARONTE_ISOLATION_MODULE_SHA256: require('../.claude/routing/isolation-guard.cjs').moduleDigest(KIT) };

test('F01 T22: A aperta: un secondo piano è negato e un secondo worker non scrive', () => {
  const p = scenario();
  shared.first = plan(p, 'a').id;
  assert.equal(brief(p, 'a', shared.first), null);
  assert.equal(edit(p, 'worker-a', 'src/a.cjs', good('a')), null);
  assert.ok(edit(p, 'intruso', 'src/a.cjs', 'x'));
  assert.match(brief(p, 'a', plan(p, 'a').id), /Chiudi la delega scrivibile precedente/);
  assert.equal(read(p.root, 'src/a.cjs'), good('a'));
  assert.equal(grantOf(p).id, shared.first);
});

test('F03 T22: il worker di A resta nel perimetro del suo piano', () => {
  const p = scenario();
  assert.match(edit(p, 'worker-a', 'src/b.cjs', 'x'), /fuori dal perimetro/);
  assert.ok(denial(hook(p, 'enforce-worker', worker('worker-a', 'Bash', { command: 'npm test' }))));
  assert.equal(read(p.root, 'src/b.cjs'), 'module.exports = null;\n');
});

test('F02 T22: dopo la chiusura di A il suo worker e un\'altra sessione restano fuori', () => {
  const p = scenario();
  finish(p, 'worker-a', 100);
  assert.equal(delivery(p, 'check', shared.first).ok, true);
  assert.equal(delivery(p, 'review', shared.first).checks, 'pass');
  ok(routing(p, 'icm', ['check', RUN, 'a']));
  assert.ok(edit(p, 'worker-a', 'src/a.cjs', 'x'));
  const second = plan(p, 'b').id;
  assert.equal(brief(p, 'b', second), null);
  assert.ok(edit(p, 'worker-a', 'src/b.cjs', 'x'));
  assert.ok(edit(p, 'worker-b', 'src/b.cjs', 'x', { session_id: 's2' }));
  finish(p, 'worker-b', 100);
  hook(p, 'record-telemetry', { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_use_id: 'delega-' + p.calls, tool_response: { agentId: 'worker-b' } });
  delivery(p, 'review', second);
  assert.equal(grantOf(p), null);
});

test('F05 T22: B sbagliata: la fase non si chiude e C resta ferma; corretta e verificata, C parte', () => {
  const p = scenario();
  const wrong = deliver(p, 'b', 'worker-b1', "module.exports = () => 'sbagliato';\n");
  assert.deepEqual([wrong.passed, wrong.result.checks], [false, 'fail']);
  assert.notEqual(routing(p, 'icm', ['check', RUN, 'b']).status, 0);
  assert.notEqual(gate(p, 'c').status, 0);
  const right = deliver(p, 'b', 'worker-b2', good('b'));
  assert.deepEqual([right.passed, right.result.checks], [true, 'pass']);
  assert.notEqual(gate(p, 'c').status, 0, 'la revisione non basta: serve il check della fase');
  ok(routing(p, 'icm', ['check', RUN, 'b']));
  assert.equal(ok(gate(p, 'c')).ready, true);
  write(p.root, 'src/a.cjs', good('altro'));
  assert.notEqual(gate(p, 'c').status, 0, 'un output cambiato toglie la prova');
  write(p.root, 'src/a.cjs', good('a'));
  assert.equal(ok(gate(p, 'c')).ready, true);
});

test('F10 T22: senza prova di qualità o approvazione l\'autopilota non continua; con l\'impronta giusta sì', () => {
  const p = scenario();
  git(p.root, 'add', '-A');
  git(p.root, 'commit', '-qm', 'A e B');
  const code = routing(p, 'autopilot', ['fingerprint', RUN]);
  assert.equal(code.status, 1);
  assert.match(code.stderr, /fase rifiutata c: output quality\.json/);
  const line = /^autopilota approva .+$/m.exec(routing(p, 'autopilot', ['fingerprint', DOCS]).stdout)[0];
  const transcript = path.join(p.base, 'chat.jsonl');
  fs.writeFileSync(transcript, [{ type: 'user', message: { role: 'user', content: line } }, { type: 'assistant', uuid: 'c1', message: { role: 'assistant', content: [] } }].map(row => JSON.stringify(row)).join('\n') + '\n');
  const say = prompt => hook(p, 'coordinator-stop', { hook_event_name: 'UserPromptSubmit', prompt, transcript_path: transcript });
  const stop = () => hook(p, 'coordinator-stop', { hook_event_name: 'Stop', transcript_path: transcript });
  say('continua');
  assert.equal(stop(), null);
  say('autopilota approva ' + DOCS + ' 00000000');
  assert.equal(stop(), null);
  say(line);
  const go = stop();
  assert.equal(go.decision, 'block');
  assert.match(go.reason, /guida/);
  say('autopilota stop');
  assert.notEqual(stop()?.decision, 'block');
});

test('F06 T22: C in una copia isolata: si applica solo il candidato revisionato', () => {
  const p = scenario();
  write(p.root, '.claude/settings.local.json', JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  const { id, candidateDir } = plan(p, 'c', isolated), file = path.join(candidateDir, 'src', 'c.cjs');
  assert.equal(brief(p, 'c', id, { env: isolated }), null);
  assert.equal(edit(p, 'worker-c', 'src/c.cjs', good('c'), { file, env: isolated }), null);
  finish(p, 'worker-c', 100, isolated);
  assert.equal(delivery(p, 'check', id, isolated).ok, true);
  const review = delivery(p, 'review', id, isolated);
  assert.equal(read(p.root, 'src/c.cjs'), 'module.exports = null;\n');
  const apply = digest => {
    const report = path.join(p.base, 'report.json');
    fs.writeFileSync(report, JSON.stringify({ patchDigest: review.patchDigest, candidateDigest: digest, verdict: 'APPROVATO', criteria: [{ id: 'c1', outcome: 'APPROVATO' }] }));
    return routing(p, 'delivery', ['apply', id, report, '--confirm', '--allow-simulated'], { env: isolated });
  };
  assert.notEqual(apply('0'.repeat(64)).status, 0);
  assert.equal(read(p.root, 'src/c.cjs'), 'module.exports = null;\n');
  const applied = apply(review.candidateDigest);
  assert.equal(applied.status, 0, applied.stderr + applied.stdout);
  assert.equal(read(p.root, 'src/c.cjs'), good('c'));
  ok(routing(p, 'icm', ['check', RUN, 'c']));
  assert.equal(ok(routing(p, 'icm', ['status', RUN])).next, null);
});

test('F04 T22: la PTC installata legge e non modifica il progetto; un worker che scrive non può usarla', () => {
  const p = scenario();
  const before = git(p.root, 'status', '--porcelain'), file = path.join(p.base, 'letture.json');
  fs.writeFileSync(file, JSON.stringify({ recipe: 'grep_rank', pattern: 'module', glob: 'src/**/*.cjs' }));
  const found = node(p, 'tools/ptc-local/ptc-local.cjs', [file]);
  assert.equal(found.status, 0, found.stderr + found.stdout);
  assert.match(found.stdout, /src\/a\.cjs/);
  assert.equal(git(p.root, 'status', '--porcelain'), before);
  assert.ok(denial(hook(p, 'enforce-worker', worker('worker-c', 'mcp__ptc__ptc_run', { plan: {} }))));
});

test('F09 T22: l\'osservazione non concede: una delega negata resta negata anche con i controlli nuovi in observe', () => {
  const p = scenario();
  write(p.root, 'src/b.cjs', "module.exports = () => 'sbagliato';\n");
  assert.match(brief(p, 'c', plan(p, 'c').id), /fase|dipendenz|ICM/i);
  write(p.root, 'src/b.cjs', good('b'));
  assert.ok(denial(hook(p, 'validate-agent-brief', { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'x', tool_input: { subagent_type: PROFILE, prompt: 'scrivi src/c.cjs' } })));
  assert.equal(grantOf(p), null);
});

test('F07 T22: consumi e prenotazioni entro il limite; oltre, la delega non nasce', () => {
  const p = scenario();
  const before = ledger(p);
  assert.ok(before.consumed > 0 && before.consumed + before.reserved <= LIMIT);
  finish(p, 'lettore', LIMIT);
  assert.match(brief(p, 'a', plan(p, 'a').id), /Ammissioni sospese/);
  assert.equal(grantOf(p), null);
});

test('F11 T22: un lavoro leggero senza prova di qualità resta un debito dopo il riavvio', () => {
  const p = scenario();
  const { id } = plan(p, 'a'), other = { session_id: 's3' };
  const env = { UB_TOOLS_DIR: path.join(p.base, 'ub') };
  fs.mkdirSync(env.UB_TOOLS_DIR);
  for (const name of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(env.UB_TOOLS_DIR, name), '');
  const prompt = ['OBIETTIVO: correggi src/a.cjs', 'INPUT: nessuno', 'ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []', 'RIUSO: nessuno: nessuna funzione nuova', 'LAVORO_LEGGERO: correzione puntuale di un modulo', 'FATTI: nessuno', 'VINCOLI: solo il file del piano',
    'ROUTING: sviluppo', 'CAPABILITY: write', 'REVIEW_ID: ' + id, 'USCITA: esito', 'VERIFICA: test mirato'].join('\n');
  assert.equal(denial(hook(p, 'validate-agent-brief', { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'leggera', ...other, tool_input: { subagent_type: PROFILE, prompt } }, env)), null);
  assert.equal(edit(p, 'worker-d', 'src/a.cjs', good('a') + '// nota\n', other), null);
  delivery(p, 'check', id);
  delivery(p, 'review', id);
  assert.notEqual(routing(p, 'light-path', ['close', id]).status, 0);
  assert.notEqual(routing(p, 'light-path', ['settle', id]).status, 0);
  assert.deepEqual(ok(routing(p, 'light-path', ['status'])).debts.map(debt => debt.id), [id]);
});

test('F08 T22: ogni delega del percorso è arrivata a un esito e non resta nulla di aperto', () => {
  const p = scenario();
  assert.deepEqual(ok(routing(p, 'state', ['status'])).suspended, null);
  // La continuazione dell'autopilota fermata a metà diventa «incerta» a fine sessione: la sua quota non si libera da sola.
  hook(p, 'record-telemetry', { hook_event_name: 'SessionEnd', transcript_path: path.join(p.base, 'chat.jsonl') });
  const rows = fs.readFileSync(path.join(p.work, 'journal.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const count = outcome => rows.filter(row => row.outcome === outcome).length;
  assert.ok(count('intent') >= 10);
  assert.equal(count('intent'), count('committed'));
  assert.equal(rows.at(-1).kind, 'release');
  assert.deepEqual([...new Set(Object.values(ledger(p).records).map(record => record.phase))].filter(phase => !['settled', 'cancelled', 'unknown'].includes(phase)), []);
});
