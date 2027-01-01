const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
const { makeIndex } = require('./helpers/fsr-index.cjs');

const kit = path.resolve(__dirname, '..');
const enforce = path.join(kit, '.claude', 'hooks', 'enforce-worker.cjs');
const validator = path.join(kit, '.claude', 'hooks', 'validate-agent-brief.cjs');
const config = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-web-config-'));
const fsrDir = makeIndex();
test.after(() => { fs.rmSync(config, { recursive: true, force: true }); fs.rmSync(fsrDir, { recursive: true, force: true }); });

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-web-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0);
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(dir, '.claude', 'agents'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(dir, '.claude', 'routing', 'policy.json'));
  return dir;
}
function baseEnv() {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CARONTE_SKILL_INDEX: fsrDir };
  for (const key of Object.keys(env)) if (key.startsWith('CARONTE_') && key !== 'CARONTE_SKILL_INDEX') delete env[key];
  return env;
}
function isolatedEnv(extra = {}) {
  return {
    ...baseEnv(), CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
    CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'),
    CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit), ...extra,
  };
}
function runHook(script, root, env, event) {
  // Valuta solo la policy dell'hook: non invoca provider o strumenti.
  env = { ...env, NODE_OPTIONS: '--require=' + path.join(kit, 'tests/helpers/route-policy-preload.cjs'), CARONTE_TEST_POLICY_EFFECTS: 'WebSearch,WebFetch,mcp__fsr__search_capabilities,host.apply' };
  const result = spawnSync(process.execPath, [script], {
    cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root }, input: JSON.stringify({ session_id: 's', cwd: root, ...event }), encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}
const run = (root, env, event) => runHook(enforce, root, env, event);
const web = 'ricerca-web-haiku';
const worker = (type, tool_name, tool_input) => ({ agent_id: 'w1', agent_type: type, tool_name, tool_input });
const denied = (d, pattern) => {
  assert.ok(d, 'atteso diniego, uscita vuota');
  assert.equal(d.permissionDecision, 'deny');
  if (pattern) assert.match(d.permissionDecisionReason, pattern);
};
const okUrl = { url: 'https://example.com/x', prompt: 'riassumi' };

test('(a) ricerca-web-haiku con isolamento attivo: WebSearch e WebFetch validi consentiti', t => {
  const root = temporary(t), env = isolatedEnv();
  assert.equal(run(root, env, worker(web, 'WebSearch', { query: 'node test runner' })), null);
  assert.equal(run(root, env, worker(web, 'WebFetch', okUrl)), null);
});

test('(b) senza isolamento (anche fail-closed) ricerca-web-haiku e negato', t => {
  const root = temporary(t);
  denied(run(root, baseEnv(), worker(web, 'WebSearch', { query: 'x' })), /modalità isolata/);
  denied(run(root, baseEnv(), worker(web, 'WebFetch', okUrl)), /modalità isolata/);
  // Isolamento richiesto ma modulo non valido: fail-closed.
  const broken = isolatedEnv({ CARONTE_ISOLATION_MODULE_SHA256: '0'.repeat(64) });
  denied(run(root, broken, worker(web, 'WebSearch', { query: 'x' })));
  denied(run(root, broken, worker(web, 'WebFetch', okUrl)));
  const missing = isolatedEnv(); delete missing.CARONTE_ISOLATION_MODULE;
  denied(run(root, missing, worker(web, 'WebFetch', okUrl)));
});

test('(c) ogni altro agent e negato per WebFetch/WebSearch, con e senza isolamento', t => {
  const root = temporary(t);
  const others = ['ecc:tdd-guide', 'ecc-tdd-guide', 'ricerca-haiku', 'general-purpose', 'implementazione-sonnet', 'Explore', 'claude'];
  for (const env of [isolatedEnv(), baseEnv()]) for (const type of others) {
    denied(run(root, env, worker(type, 'WebFetch', okUrl)));
    denied(run(root, env, worker(type, 'WebSearch', { query: 'x' })));
  }
});

test('(d) limiti di input per ricerca-web-haiku in isolamento', t => {
  const root = temporary(t), env = isolatedEnv();
  const badUrls = ['http://example.com', 'https://user:pw@example.com', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x',
    'https://[::1]/x', 'https://intranet.local/x', 'file:///etc/passwd', 'non-un-url', 'https://example.com/' + 'a'.repeat(1024)];
  for (const url of badUrls) denied(run(root, env, worker(web, 'WebFetch', { url, prompt: 'x' })), undefined);
  denied(run(root, env, worker(web, 'WebFetch', { url: 'https://example.com/x', prompt: 'p'.repeat(2001) })));
  denied(run(root, env, worker(web, 'WebFetch', { prompt: 'x' })));
  denied(run(root, env, worker(web, 'WebFetch', { url: null })));
  for (const query of ['', '   ', undefined, null, 'q'.repeat(301)]) denied(run(root, env, worker(web, 'WebSearch', { query })));
  denied(run(root, env, worker(web, 'WebSearch', {})));
  // Ai limiti: consentiti.
  assert.equal(run(root, env, worker(web, 'WebSearch', { query: 'q'.repeat(300) })), null);
  const edge = 'https://example.com/' + 'a'.repeat(1004);
  assert.equal(edge.length, 1024);
  assert.equal(run(root, env, worker(web, 'WebFetch', { url: edge, prompt: 'p'.repeat(2000) })), null);
});

test('(e) ricerca-web-haiku di sola lettura: strumenti di scrittura/esecuzione negati anche con isolamento', t => {
  const root = temporary(t);
  const calls = [['Bash', { command: 'npm test' }], ['PowerShell', { command: 'Get-ChildItem' }], ['Edit', { file_path: 'a.txt', old_string: 'a', new_string: 'b' }],
    ['Write', { file_path: 'a.txt', content: 'x' }], ['MultiEdit', { file_path: 'a.txt', edits: [] }], ['NotebookEdit', { notebook_path: 'a.ipynb' }],
    ['Agent', { subagent_type: 'general-purpose', prompt: 'x' }], ['mcp__filesystem__write_file', { path: 'a.txt', content: 'x' }]];
  for (const env of [isolatedEnv(), baseEnv()]) for (const [tool, input] of calls) denied(run(root, env, worker(web, tool, input)), undefined);
  const env = isolatedEnv();
  denied(run(root, env, worker(web, 'Read', { file_path: '.env' })));
  assert.equal(run(root, env, worker(web, 'Read', { file_path: 'README.md' })), null);
  assert.equal(run(root, env, worker(web, 'Grep', { pattern: 'x', path: 'src' })), null);
  assert.equal(run(root, env, worker(web, 'Glob', { pattern: '**/*.js' })), null);
  assert.equal(run(root, env, worker(web, 'mcp__fsr__search_capabilities', { query: 'x' })), null);
});

test('(f) il coordinatore (senza agent_id) non e toccato dalla regola web', t => {
  const root = temporary(t);
  for (const env of [isolatedEnv(), baseEnv()]) {
    assert.equal(run(root, env, { tool_name: 'WebFetch', tool_input: okUrl }), null);
    assert.equal(run(root, env, { tool_name: 'WebSearch', tool_input: { query: 'x' } }), null);
  }
});

test('(g) validatore dei brief: ricerca-web-haiku richiede isolamento e sola lettura', t => {
  const root = temporary(t);
  const brief = (constraints = '') => [
    'OBIETTIVO: cerca la documentazione ufficiale',
    'INPUT: nessuno', 'ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []',
    'FATTI: serve una sintesi con le fonti',
    'VINCOLI: sola lettura', 'ROUTING: ricerca', ...(constraints ? [constraints] : []),
    'USCITA: sintesi con URL', 'VERIFICA: ogni affermazione ha una fonte',
  ].join('\n');
  const delegate = prompt => ({ tool_name: 'Agent', tool_input: { subagent_type: web, prompt } });
  denied(runHook(validator, root, baseEnv(), delegate(brief())), /modalità isolata/);
  assert.equal(runHook(validator, root, isolatedEnv(), delegate(brief())), null);
  denied(runHook(validator, root, isolatedEnv(), delegate(brief('CAPABILITY: write\nREVIEW_ID: 9cfc7e2f-7e9f-4fbd-b37b-1d9b87598a5d'))), /sola lettura/);
});

test('(h) il profilo e il solo agent con strumenti web, con tools esatti', () => {
  const dir = path.join(kit, '.claude', 'agents');
  const tools = file => (fs.readFileSync(path.join(dir, file), 'utf8').match(/^tools:[ \t]*(.*)$/m) || [])[1];
  assert.equal(tools(web + '.md'), 'Glob, Grep, Read, WebFetch, WebSearch');
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.md') && f !== web + '.md')) {
    assert.doesNotMatch(tools(file) || '', /WebFetch|WebSearch/, file);
  }
});

test('(i) nessuna cartella residua in os.tmpdir()', t => {
  const before = new Set(fs.readdirSync(os.tmpdir()));
  const root = temporary(t);
  denied(run(root, baseEnv(), worker('ricerca-haiku', 'WebFetch', okUrl)));
  fs.rmSync(root, { recursive: true, force: true });
  const leaked = fs.readdirSync(os.tmpdir()).filter(n => !before.has(n) && /^caronte-web-(?!config)/.test(n));
  assert.deepEqual(leaked, []);
});

test('guard reale nega WebSearch senza host attendibile, senza chiamare provider', t => {
  const root = temporary(t), event = worker(web, 'WebSearch', { query: 'x' });
  const result = spawnSync(process.execPath, [enforce], { cwd: root, env: { ...isolatedEnv(), CLAUDE_PROJECT_DIR: root }, input: JSON.stringify({ session_id: 's', cwd: root, ...event }), encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(JSON.parse(result.stdout).hookSpecificOutput.permissionDecisionReason, /host e verificatore non separati/);
});
