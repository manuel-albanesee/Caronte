'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
// Isola la suite dalla configurazione dello sviluppatore.
for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_')) delete process.env[key];
const configDir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte config f04-t12-')));
process.env.CLAUDE_CONFIG_DIR = configDir;
test.after(() => fs.rmSync(configDir, { recursive: true, force: true }));
const kit = path.resolve(__dirname, '..');
const CLI = path.join(kit, 'tools', 'ptc-local', 'ptc-local.cjs');
const enforceHook = path.join(kit, '.claude', 'hooks', 'enforce-worker.cjs');
const { createSession, dispatch } = require(path.join(kit, 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));
const { enforceWorker } = require('../.claude/routing/delivery.cjs');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
const RUN = 'mcp__ptc__ptc_run';
const VALIDATE = 'mcp__ptc__ptc_validate';
const CANARY = 'CANARINO_T12';
const P_IN = { recipe: 'multi_grep', patterns: [CANARY], glob: 'data/**/*.txt' };
const P_OUT = { recipe: 'grep_rank', pattern: CANARY, glob: 'data/**/*.txt' };

function tmp(t, prefix) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function fixture(t) {
  const root = tmp(t, 'caronte-f04-t12-');
  fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'data', 'uno.txt'), 'riga con ' + CANARY + '\naltra\n');
  fs.writeFileSync(path.join(root, 'data', 'due.txt'), 'niente\n');
  return root;
}
function cli(root, plan, ...flags) {
  const file = path.join(root, 'piano.json');
  fs.writeFileSync(file, typeof plan === 'string' ? plan : JSON.stringify(plan));
  const r = spawnSync(process.execPath, [CLI, ...flags, file], { cwd: root, encoding: 'utf8' });
  return r;
}
// Il server MCP legge la root da process.cwd(): si entra nella fixture solo per la chiamata.
async function mcp(session, name, plan) {
  const cwd = process.cwd();
  process.chdir(session.root);
  try { return await dispatch({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { plan: JSON.stringify(plan) } } }, session); } finally { process.chdir(cwd); }
}

test('F04 T12: piano in ambito, CLI e MCP ptc_run danno lo stesso stdout; ptc_validate non legge i dati', async t => {
  const root = fixture(t);
  const c = cli(root, P_IN);
  assert.equal(c.status, 0, c.stderr);
  const session = createSession({ enabled: true, root });
  const r = await mcp(session, 'ptc_run', P_IN);
  assert.equal(r.result.isError, false);
  assert.equal(r.result.content[0].text, c.stdout);
  assert.ok(c.stdout.includes('data/uno.txt'), 'il conteggio trova il file con il canarino');
  const before = await mcp(session, 'ptc_validate', P_IN);
  assert.equal(before.result.isError, false);
  assert.deepEqual(JSON.parse(before.result.content[0].text), { valid: true });
  assert.ok(!before.result.content[0].text.includes(CANARY));
  fs.rmSync(path.join(root, 'data'), { recursive: true, force: true });
  const after = await mcp(session, 'ptc_validate', P_IN);
  assert.deepEqual(after, before);
});

test('F04 T12: piano fuori ambito, il CLI lo esegue, MCP run e validate danno E_SCOPE', async t => {
  const root = fixture(t);
  const c = cli(root, P_OUT);
  assert.equal(c.status, 0, c.stderr);
  assert.ok(c.stdout.length > 0);
  const session = createSession({ enabled: true, root });
  for (const name of ['ptc_run', 'ptc_validate']) {
    const r = await mcp(session, name, P_OUT);
    assert.equal(r.result.isError, true, name);
    assert.equal(JSON.parse(r.result.content[0].text).error.code, 'E_SCOPE', name);
  }
});

test('F04 T12: in strict il diniego del worker è identico per ogni piano, per run e validate, in processo e via hook', t => {
  const root = tmp(t, 'caronte-f04-t12-strict-');
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir, CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
    CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit) };
  const saved = {};
  for (const k of Object.keys(env).filter(k => k.startsWith('CARONTE_'))) { saved[k] = process.env[k]; process.env[k] = env[k]; }
  t.after(() => { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });
  const inputs = [{ plan: P_IN }, { plan: P_OUT }, { plan: { handle: 'x', op: 'get' } }, { plan: 'non json {' }, {}];
  const message = tool => 'Modalità isolata: il runner PTC legge la root reale, non la copia del worker; strumento negato (' + tool + ').';
  for (const type of ['ricerca-haiku', 'Explore', 'decisione-opus']) for (const tool of [RUN, VALIDATE]) for (const tool_input of inputs) {
    const event = { agent_id: 'w1', agent_type: type, tool_name: tool, tool_input, session_id: 's', cwd: root };
    assert.throws(() => enforceWorker(root, event), { message: message(tool) }, type + ' ' + tool);
  }
  for (const tool of [RUN, VALIDATE]) {
    const event = { session_id: 's', cwd: root, agent_id: 'w1', agent_type: 'ricerca-haiku', tool_name: tool, tool_input: { plan: P_IN } };
    const r = spawnSync(process.execPath, [enforceHook], { cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root }, input: JSON.stringify(event), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const d = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(d.permissionDecision, 'deny');
    assert.ok(String(d.permissionDecisionReason).includes(message(tool)), d.permissionDecisionReason);
  }
});
