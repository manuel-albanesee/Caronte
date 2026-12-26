const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc v3 config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
const { kitAsset, install } = require('../install.cjs');
const { spawnSync } = require('node:child_process');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
const policyLib = require('../.claude/routing/policy.cjs');
const { runPlan } = require('../tools/ptc-local/ptc-local.cjs');

const kit = path.resolve(__dirname, '..');
const ORIGIN = 'c6d3983';
const HEAD_V3 = '9b69fd9';
const git = (...args) => execFileSync('git', args, { cwd: kit, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const hasCommit = (c) => { try { execFileSync('git', ['cat-file', '-e', c], { cwd: kit, stdio: 'ignore' }); return true; } catch { return false; } };
const hasOrigin = () => hasCommit(ORIGIN) && hasCommit(HEAD_V3);
const sha = (text) => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

test('kitAsset esclude fixture, report, log e jsonl di tools/ptc-local', () => {
  for (const rel of ['tools/ptc-local/fixtures/a.cjs', 'tools/ptc-local/reports/x.md', 'tools/ptc-local/runs.jsonl',
    'tools/ptc-local/a.log', 'tools/ptc-local/b.report.json']) assert.strictEqual(kitAsset(rel), false, rel);
  for (const rel of ['tools/ptc-local/ptc-local.cjs', 'tools/ptc-local/cache.cjs', 'tools/ptc-local/learn.cjs']) assert.strictEqual(kitAsset(rel), true, rel);
});

test('ptcV3Hashes elenca i file del kit cambiati tra c6d3983 e 9b69fd9', (t) => {
  if (!hasOrigin()) { t.skip('commit ' + ORIGIN + ' o ' + HEAD_V3 + ' assente nel clone'); return; }
  // Intervallo fisso: il test non dipende dalle modifiche successive.
  const changed = git('diff', '--name-only', ORIGIN, HEAD_V3).split('\n').map((s) => s.trim()).filter(Boolean)
    .filter((rel) => kitAsset(rel));
  const expected = {};
  for (const rel of changed.sort()) {
    let old;
    try { old = git('show', ORIGIN + ':' + rel); } catch { continue; }
    let now;
    try { now = git('show', HEAD_V3 + ':' + rel); } catch { continue; }
    if (sha(old) !== sha(now)) expected[rel] = sha(old);
  }
  const previous = JSON.parse(fs.readFileSync(path.join(kit, 'previous-files.json'), 'utf8'));
  assert.deepStrictEqual(previous.ptcV3Hashes, expected);
});

const rules = ['mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate'];
const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const readJson = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const ptcRules = (root) => readJson(root, '.claude/settings.local.json').permissions.allow.filter((r) => r.startsWith('mcp__ptc__'));
function withProject(fn) {
  const root = tmp('ptc v3 proj-');
  const saved = process.env.CARONTE_PTC_MCP;
  try { return fn(root); } finally {
    if (saved === undefined) delete process.env.CARONTE_PTC_MCP; else process.env.CARONTE_PTC_MCP = saved;
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('T19 (a) prima installazione: moduli identici al kit, nessun file escluso', () => withProject((root) => {
  install(root, false, null, true);
  const dir = path.join(kit, 'tools', 'ptc-local');
  for (const name of fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name)) {
    const rel = 'tools/ptc-local/' + name;
    if (!kitAsset(rel)) { assert.strictEqual(fs.existsSync(path.join(root, rel)), false, rel); continue; }
    assert.strictEqual(sha(fs.readFileSync(path.join(root, rel), 'utf8')), sha(fs.readFileSync(path.join(kit, rel), 'utf8')), rel);
  }
  assert.strictEqual(fs.existsSync(path.join(root, 'tools/ptc-local/fixtures')), false);
}));

test('T19 (b) secondo aggiornamento idempotente, nessun duplicato', () => withProject((root) => {
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { altro: { command: 'x' } } }));
  install(root, false, null, true);
  assert.deepStrictEqual(install(root, false, null, true).changed, []);
  const mcp = readJson(root, '.mcp.json');
  assert.deepStrictEqual(Object.keys(mcp.mcpServers).sort(), ['altro', 'ptc']);
  assert.deepStrictEqual(mcp.mcpServers.altro, { command: 'x' });
  assert.deepStrictEqual(ptcRules(root), rules);
}));

test('T19 (c) voce ptc obsoleta aggiornata, server esterni intatti', () => withProject((root) => {
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { altro: { command: 'x' }, ptc: { command: 'vecchio', args: ['a'] } } }));
  install(root, false, null, true);
  const mcp = readJson(root, '.mcp.json');
  assert.deepStrictEqual(mcp.mcpServers.ptc, { command: 'node', args: [path.join(fs.realpathSync(root), 'tools/ptc-local/ptc-mcp-server.cjs')] });
  assert.deepStrictEqual(mcp.mcpServers.altro, { command: 'x' });
}));

test('T19 (d) opt-out off rimuove ptc e permessi, senza off torna una sola volta', () => withProject((root) => {
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { altro: { command: 'x' } } }));
  install(root, false, null, true);
  process.env.CARONTE_PTC_MCP = 'off';
  install(root, false, null, true);
  assert.deepStrictEqual(readJson(root, '.mcp.json').mcpServers, { altro: { command: 'x' } });
  assert.deepStrictEqual(ptcRules(root), []);
  delete process.env.CARONTE_PTC_MCP;
  install(root, false, null, true);
  assert.deepStrictEqual(Object.keys(readJson(root, '.mcp.json').mcpServers).sort(), ['altro', 'ptc']);
  assert.deepStrictEqual(ptcRules(root), rules);
}));

test('T19 (e) hash noto aggiorna senza conflitto, contenuto personalizzato blocca', (t) => {
  if (!hasOrigin()) { t.skip('commit ' + ORIGIN + ' assente nel clone'); return; }
  const rel = 'tools/ptc-local/ptc-mcp-server.cjs';
  const previous = JSON.parse(fs.readFileSync(path.join(kit, 'previous-files.json'), 'utf8'));
  assert.ok(previous.ptcV3Hashes[rel]);
  withProject((root) => {
    install(root, false, null, true);
    const target = path.join(root, rel);
    const old = git('show', ORIGIN + ':' + rel);
    assert.strictEqual(sha(old), previous.ptcV3Hashes[rel]);
    fs.writeFileSync(target, old);
    install(root, false, null, true);
    assert.strictEqual(sha(fs.readFileSync(target, 'utf8')), sha(fs.readFileSync(path.join(kit, rel), 'utf8')));
    fs.writeFileSync(target, 'personalizzato\n');
    assert.throws(() => install(root, false, null, true), new RegExp('Conflitto, file personalizzato: ' + rel.replace(/[.\/]/g, '\\$&')));
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'personalizzato\n');
  });
});

const PLAN = JSON.stringify({ version: 1, steps: [{ id: 'f', tool: 'glob', args: { pattern: '*.txt' } }], output: 'f' });
test('T20 calls.jsonl: un record per esecuzione, nessun file con telemetria off', async () => {
  const root = tmp('ptc v3 run-'), logDir = tmp('ptc v3 log-'), saved = process.env.CARONTE_PTC_TELEMETRY;
  try {
    fs.writeFileSync(path.join(root, 'a.txt'), 'x');
    delete process.env.CARONTE_PTC_TELEMETRY;
    const result = await runPlan(PLAN, { root, logDir });
    assert.strictEqual(result.exitCode, 0);
    const records = fs.readFileSync(path.join(logDir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.strictEqual(records.length, 1);
    assert.deepStrictEqual(Object.keys(records[0]).sort(), ['at', 'calls', 'planHash']);
    assert.strictEqual(records[0].calls, 1);
    const off = tmp('ptc v3 off-');
    try {
      process.env.CARONTE_PTC_TELEMETRY = 'off';
      const quiet = await runPlan(PLAN, { root, logDir: off });
      assert.strictEqual(quiet.exitCode, result.exitCode);
      assert.strictEqual(quiet.stdout, result.stdout);
      assert.strictEqual(quiet.outputHash, result.outputHash);
      assert.strictEqual(fs.existsSync(path.join(off, 'attempts.jsonl')), false);
    } finally { fs.rmSync(off, { recursive: true, force: true }); }
  } finally {
    if (saved === undefined) delete process.env.CARONTE_PTC_TELEMETRY; else process.env.CARONTE_PTC_TELEMETRY = saved;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(logDir, { recursive: true, force: true });
  }
});

test('T20 coordinatore: ptc_run sempre negato (testo D1), ptc_validate mai negato, confine maxReads sul CLI via Bash', () => {
  const root = tmp('ptc v3 coord-');
  try {
    assert.strictEqual(spawnSync('git', ['init', '-q', root]).status, 0);
    fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
    fs.copyFileSync(path.join(kit, '.claude/routing/policy.json'), path.join(root, '.claude/routing/policy.json'));
    const policy = policyLib.load(root, { CARONTE_DELEGATION: 'strict' });
    const max = policy.coordinator.strict.maxReads;
    assert.ok(Number.isInteger(max) && max > 1);
    const file = path.join(root, '.git', 'caronte-routing', 'session-' + crypto.createHash('sha256').update('s').digest('hex').slice(0, 16) + '.json');
    const put = (reads) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ turn: 0, reads, editLines: 0, editFiles: [], ptcSeenAt: Date.now() }));
    };
    const event = (tool_name, tool_input = {}) => ({ session_id: 's', cwd: root, tool_name, tool_input });
    const cli = () => event('Bash', { command: 'node tools/ptc-local/ptc-local.cjs piano.json' });
    for (const reads of [0, max - 1, max]) {
      put(reads);
      assert.throws(() => policyLib.coordinatorPre(policy, root, event('mcp__ptc__ptc_run')),
        /Il coordinatore non usa mcp__ptc__ptc_run: con Bash la misura non mostra vantaggio\. Delega l'aggregazione \(icm_summary, file_stats, multi_grep\) a ricerca-haiku \(ROUTING: ricerca\) oppure usa Read, Grep o Glob\./, 'reads ' + reads);
    }
    put(max);
    assert.doesNotThrow(() => policyLib.coordinatorPre(policy, root, event('mcp__ptc__ptc_validate')));
    put(max - 1);
    assert.doesNotThrow(() => policyLib.coordinatorPre(policy, root, cli()));
    put(max);
    assert.throws(() => policyLib.coordinatorPre(policy, root, cli()), /letture/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('T20 worker: ptc ammesso solo agli agent di sola lettura senza Bash, strict nega, nome ignoto negato', () => {
  const root = tmp('ptc v3 worker-');
  const config = tmp('ptc v3 wcfg-');
  try {
    assert.strictEqual(spawnSync('git', ['init', '-q', root]).status, 0);
    const hook = path.join(kit, '.claude', 'hooks', 'enforce-worker.cjs');
    const base = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const key of Object.keys(base)) if (key.startsWith('CARONTE_')) delete base[key];
    const strictEnv = { ...base, CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
      CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit) };
    const run = (env, ev) => {
      const r = spawnSync(process.execPath, [hook], { cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root },
        input: JSON.stringify({ session_id: 's', cwd: root, tool_input: {}, ...ev }), encoding: 'utf8' });
      assert.strictEqual(r.status, 0, r.stderr);
      return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
    };
    const worker = (tool_name, agent_type = 'ricerca-haiku') => ({ agent_id: 'w1', agent_type, tool_name });
    for (const name of ['mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate']) {
      assert.strictEqual(run(base, worker(name)), null, name);
      assert.strictEqual(run(base, { tool_name: name }), null, name + ' coordinatore senza agent_id');
      for (const type of ['ecc-tdd-guide', 'plugin:x']) {
        const denied = run(base, worker(name, type));
        assert.strictEqual(denied.permissionDecision, 'deny', name + ' ' + type);
        assert.match(denied.permissionDecisionReason, /riservato agli agent di sola lettura senza Bash/, name + ' ' + type);
      }
      const d = run(strictEnv, worker(name));
      assert.strictEqual(d.permissionDecision, 'deny');
      assert.match(d.permissionDecisionReason, /Modalità isolata: il runner PTC legge la root reale/);
    }
    const unknown = run(base, worker('mcp__ptc__altro'));
    assert.strictEqual(unknown.permissionDecision, 'deny');
    assert.match(unknown.permissionDecisionReason, /Strumento ptc non riconosciuto/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(config, { recursive: true, force: true });
  }
});
