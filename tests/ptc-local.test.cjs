'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MODULE = path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs');
const { validatePlan, executePlan, runPlan, canonical, hashOf, resolveGitDir, PtcError } = require(MODULE);

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-local-')));
  for (const [name, content] of Object.entries(files || {})) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
function symlinksAllowed() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-local-symcheck-'));
  try {
    fs.symlinkSync(d, path.join(d, 'l'));
    return true;
  } catch (e) {
    if (e.code === 'EPERM') return false;
    throw e;
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}
const SYMLINK_SKIP = { skip: symlinksAllowed() ? false : 'symlink non permessi (EPERM, Windows senza privilegio)' };
const plan = (steps, extra) => ({ version: 1, steps, output: steps[steps.length - 1].id, ...extra });
const run = (p, root, opts) => executePlan(p, { root, ...opts });
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
const val = (steps, root, extra) => run(plan(steps, extra), root).value;
const T = (id, tool, args, more) => ({ id, tool, args, ...more });
const O = (id, op, from, more) => ({ id, op, from, ...more });

test('validazione: piano valido e piani non validi', () => {
  assert.ok(validatePlan(plan([T('a', 'stat', { path: 'x' })])));
  const bad = (p, c) => assert.equal(code(() => validatePlan(p)), c);
  bad(plan([T('a', 'stat', { path: 'x' }), T('a', 'stat', { path: 'y' })]), 'E_SCHEMA');
  bad(plan([O('a', 'count', 'zzz')]), 'E_REF');
  bad({ ...plan([T('a', 'stat', { path: 'x' })]), output: 'nope' }, 'E_REF');
  bad(plan([O('b', 'count', 'a'), T('a', 'stat', { path: 'x' })]), 'E_REF');
  bad(plan([T('a', 'stat', { path: { ref: 'a' } })]), 'E_REF');
  bad(plan([{ id: 'a', tool: 'stat', args: { path: 'x' }, extra: 1 }]), 'E_SCHEMA');
  bad({ ...plan([T('a', 'stat', { path: 'x' })]), foo: 1 }, 'E_SCHEMA');
  bad(plan([T('a', 'stat', { path: 'x', zzz: 1 })]), 'E_SCHEMA');
  bad(plan([T('a', 'rm', { path: 'x' })]), 'E_SCHEMA');
  bad(plan([O('a', 'eval', 'a')]), 'E_SCHEMA');
  bad(plan([{ id: 'a', tool: 'stat', op: 'count', args: { path: 'x' } }]), 'E_SCHEMA');
  bad(plan([T('a', 'glob', { pattern: '*' }), T('b', 'stat', { path: 'x' }, { each: 'a' })]), 'E_SCHEMA');
  bad(plan([T('a', 'stat', { path: 'x' })], { limits: { maxCalls: 201 } }), 'E_SCHEMA');
  bad(plan([T('a', 'stat', { path: 'x' })], { limits: { foo: 1 } }), 'E_SCHEMA');
  bad({ ...plan([T('a', 'stat', { path: 'x' })]), version: 2 }, 'E_SCHEMA');
  bad(plan([O('a', 'take', 'x', { n: 5 })]), 'E_REF');
  bad(plan([T('x', 'stat', { path: 'x' }), O('a', 'take', 'x', { n: 5000 })]), 'E_SCHEMA');
  bad(plan([T('x', 'stat', { path: 'x' }), O('a', 'filter', 'x', { where: { field: 'f', cmp: 'zz', value: 1 } })]), 'E_SCHEMA');
});

test('tool: listDir, glob, stat, readFile', () => {
  const root = mk({ 'd/b.txt': 'B', 'd/a.md': 'AA', 'd/sub/c.md': 'C', 'd/.env': 'S', 'd/k.pem': 'S', 'r.txt': '\uFEFFl1\r\nl2\rl3\n' });
  const ls = val([T('l', 'listDir', { path: 'd' })], root);
  assert.deepEqual(ls.entries.map((e) => e.name), ['a.md', 'b.txt', 'sub']);
  assert.deepEqual(ls.entries[2], { name: 'sub', type: 'dir', size: 0 });
  assert.equal(ls.entries[0].size, 2);
  assert.deepEqual(val([T('g', 'glob', { pattern: '*.md', path: 'd' })], root).matches, ['d/a.md']);
  assert.deepEqual(val([T('g', 'glob', { pattern: 'd/**/*.md' })], root).matches, ['d/a.md', 'd/sub/c.md']);
  assert.deepEqual(val([T('g', 'glob', { pattern: 'd/?.txt' })], root).matches, ['d/b.txt']);
  assert.deepEqual(val([T('s', 'stat', { path: 'd/a.md' })], root), { path: 'd/a.md', type: 'file', size: 2 });
  assert.deepEqual(val([T('s', 'stat', { path: 'nope' })], root), { path: 'nope', exists: false });
  const rf = val([T('r', 'readFile', { path: 'r.txt' })], root);
  assert.deepEqual(rf, { path: 'r.txt', text: 'l1\nl2\nl3', startLine: 1, endLine: 3, totalLines: 3, truncated: false });
  assert.equal(val([T('r', 'readFile', { path: 'r.txt', startLine: 2, endLine: 2 })], root).text, 'l2');
  assert.equal(code(() => val([T('r', 'readFile', { path: 'nope' })], root)), 'E_TOOL');
  assert.equal(code(() => val([T('r', 'readFile', { path: 'd' })], root)), 'E_TOOL');
});

test('tool: readFile oltre il massimo senza intervallo e con intervallo', () => {
  const root = mk({ 'big.txt': 'x\n'.repeat(200000) });
  assert.equal(code(() => val([T('r', 'readFile', { path: 'big.txt' })], root)), 'E_TOOL');
  const r = val([T('r', 'readFile', { path: 'big.txt', startLine: 2, endLine: 3 })], root);
  assert.equal(r.text, 'x\nx');
});

test('tool: grep ordinato, maxPerFile, errori', () => {
  const root = mk({ 'b.txt': 'foo\nbar\nfoo', 'a.txt': 'foo\nfoo', 'z/c.md': 'nofoo' });
  const g = val([T('g', 'grep', { pattern: 'fo+', glob: '**/*.txt' })], root);
  assert.deepEqual(g.matches.map((m) => m.path + ':' + m.line), ['a.txt:1', 'a.txt:2', 'b.txt:1', 'b.txt:3']);
  const m1 = val([T('g', 'grep', { pattern: 'foo', path: '.', maxPerFile: 1 })], root);
  assert.equal(m1.matches.length, 3);
  assert.equal(val([T('g', 'grep', { pattern: 'bar', path: 'b.txt' })], root).matches[0].text, 'bar');
  assert.equal(code(() => val([T('g', 'grep', { pattern: '(', path: '.' })], root)), 'E_TOOL');
  assert.equal(code(() => val([T('g', 'grep', { pattern: 'a'.repeat(201), path: '.' })], root)), 'E_TOOL');
  assert.equal(code(() => val([T('g', 'grep', { pattern: 'a' })], root)), 'E_TOOL');
});

test('tool: icmStatus proietta runId, next e fasi', () => {
  const run1 = { version: 1, runId: 'r1', stages: [{ id: 's1', contract: 'c.md', inputs: [], outputs: ['o.txt'], dependsOn: [], verify: { command: 'node', args: ['-v'] } }] };
  const root = mk({ 'run.json': JSON.stringify(run1), 'c.md': 'c' });
  const st = val([T('i', 'icmStatus', { run: 'run.json' })], root);
  assert.equal(st.runId, 'r1');
  assert.equal(st.next, 's1');
  assert.deepEqual(Object.keys(st.stages[0]).sort(), ['id', 'ok', 'reason']);
  assert.equal(st.stages[0].ok, false);
  assert.equal(code(() => val([T('i', 'icmStatus', { run: 'assente.json' })], root)), 'E_TOOL');
});

test('operazioni chiuse', () => {
  const rows = [{ p: 'b', n: 2, t: 'x' }, { p: 'a', n: 0, t: 'y' }, { p: 'b', n: 5 }, { p: 'c', n: 2, t: 'x' }];
  const root = mk({});
  const apply = (extra) => {
    const p = { version: 1, steps: [O('o', extra.op, 'seed', extra)], output: 'o' };
    return executePlan(p, { root, seed: { seed: rows } }).value;
  };
  assert.deepEqual(apply({ op: 'filter', where: { field: 'n', cmp: 'gt', value: 1 } }).map((r) => r.p), ['b', 'b', 'c']);
  assert.deepEqual(apply({ op: 'filter', where: { all: [{ field: 'n', cmp: 'gte', value: 2 }, { any: [{ field: 't', cmp: 'eq', value: 'x' }, { field: 't', cmp: 'exists', value: false }] }] } }).map((r) => r.p), ['b', 'b', 'c']);
  assert.deepEqual(apply({ op: 'filter', where: { field: 'p', cmp: 'in', value: ['a', 'c'] } }).length, 2);
  assert.deepEqual(apply({ op: 'filter', where: { field: 'p', cmp: 'startsWith', value: 'b' } }).length, 2);
  assert.deepEqual(apply({ op: 'filter', where: { field: 'n', cmp: 'contains', value: 'b' } }), []);
  assert.deepEqual(apply({ op: 'pick', fields: ['p'] })[1], { p: 'a' });
  assert.deepEqual(apply({ op: 'sort', by: [{ field: 'n', order: 'desc' }, { field: 'p' }] }).map((r) => r.p + r.n), ['b5', 'b2', 'c2', 'a0']);
  assert.deepEqual(apply({ op: 'sort', by: [{ field: 't' }] }).map((r) => r.p), ['b', 'c', 'a', 'b']);
  assert.equal(apply({ op: 'unique', field: 'p' }).length, 3);
  assert.deepEqual(apply({ op: 'group', by: 'p', aggregates: { c: { fn: 'count' }, s: { fn: 'sum', field: 'n' }, mx: { fn: 'max', field: 'n' }, f: { fn: 'first', field: 't' } } }),
    [{ key: 'a', c: 1, s: 0, mx: 0, f: 'y' }, { key: 'b', c: 2, s: 7, mx: 5, f: 'x' }, { key: 'c', c: 1, s: 2, mx: 2, f: 'x' }]);
  assert.equal(apply({ op: 'count' }), 4);
  assert.deepEqual(apply({ op: 'take', n: 1 }), [rows[0]]);
  const nested = executePlan({ version: 1, steps: [O('o', 'flatten', 'seed')], output: 'o' }, { root, seed: { seed: [[1], [2, 3]] } }).value;
  assert.deepEqual(nested, [1, 2, 3]);
  const ln = executePlan({ version: 1, steps: [O('o', 'lines', 'seed', { start: 2, end: 3 })], output: 'o' }, { root, seed: { seed: 'a\nb\nc\nd' } }).value;
  assert.deepEqual(ln, [{ n: 2, text: 'b' }, { n: 3, text: 'c' }]);
  assert.equal(code(() => executePlan({ version: 1, steps: [O('o', 'lines', 'seed')], output: 'o' }, { root, seed: { seed: 5 } })), 'E_TOOL');
  assert.equal(code(() => apply({ op: 'group', by: 'p', aggregates: { s: { fn: 'sum', field: 't' } } })), 'E_TOOL');
});

test('each, ref con percorso e from con percorso', () => {
  const root = mk({ 'd/a.md': '# A\nx', 'd/b.md': '# B\ny' });
  const out = val([
    T('files', 'glob', { pattern: 'd/*.md' }),
    T('heads', 'readFile', { path: { ref: 'f' }, startLine: 1, endLine: 1 }, { each: 'files', as: 'f' }),
    O('titles', 'pick', 'heads', { fields: ['path', 'text'] }),
    O('sorted', 'sort', 'titles', { by: [{ field: 'path', order: 'desc' }] }),
  ], root);
  assert.deepEqual(out, [{ path: 'd/b.md', text: '# B' }, { path: 'd/a.md', text: '# A' }]);
  const first = val([T('r', 'readFile', { path: 'd/a.md' }), O('l', 'lines', 'r.text', { start: 1, end: 1 })], root);
  assert.deepEqual(first, [{ n: 1, text: '# A' }]);
  const viaRef = val([T('g', 'glob', { pattern: 'd/*.md' }), T('s', 'stat', { path: { ref: 'g.matches.1' } })], root);
  assert.equal(viaRef.path, 'd/b.md');
});

test('determinismo: output identico byte per byte', () => {
  const root = mk({ 'a.txt': 'x', 'b.txt': 'x', 'c/d.txt': 'x' });
  const p = plan([T('g', 'glob', { pattern: '**/*.txt' }), T('h', 'grep', { pattern: 'x', path: '.' })]);
  const r1 = run(p, root), r2 = run(p, root);
  assert.equal(r1.text, r2.text);
  assert.equal(r1.outputHash, r2.outputHash);
  assert.equal(canonical({ b: 1, a: [{ d: 1, c: 2 }] }), '{"a":[{"c":2,"d":1}],"b":1}');
  assert.ok(r1.text.endsWith('}\n') && !r1.text.endsWith('\n\n'));
  assert.equal(hashOf('a'), hashOf('a'));
});

test('E_PATH_DENIED: fuori root, assoluti, symlink, denylist', SYMLINK_SKIP, () => {
  const outside = mk({ 'secret.txt': 's' });
  const root = mk({ '.env': 'S', 'ok.txt': 'ok', '.git/config': 'c', 'node_modules/m/i.js': 'm', 'a.key': 'k', 'credentials.json': 'x' });
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'link.txt'));
  fs.symlinkSync(path.join(root, '.env'), path.join(root, 'envlink.txt'));
  fs.symlinkSync(outside, path.join(root, 'linkdir'));
  const denied = (p) => assert.equal(code(() => val([T('r', 'readFile', { path: p })], root)), 'E_PATH_DENIED', p);
  for (const p of ['../x', 'a/../../x', outside + '/secret.txt', '/etc/passwd', 'link.txt', 'envlink.txt', 'linkdir/secret.txt', '.env', '.git/config', 'node_modules/m/i.js', 'a.key', 'credentials.json', 'ok\0.txt']) denied(p);
  assert.equal(code(() => val([T('s', 'stat', { path: '../x' })], root)), 'E_PATH_DENIED');
  const names = val([T('l', 'listDir', { path: '.' })], root).entries.map((e) => e.name);
  assert.deepEqual(names, ['ok.txt']);
  for (const n of ['.env', '.git', 'node_modules', 'a.key', 'credentials.json', 'envlink.txt', 'link.txt', 'linkdir']) assert.ok(!names.includes(n), n);
  const all = val([T('g', 'glob', { pattern: '**' })], root).matches;
  assert.deepEqual(all, ['ok.txt']);
  assert.equal(code(() => val([T('g', 'grep', { pattern: 'S', path: '.env' })], root)), 'E_PATH_DENIED');
});

test('limiti: maxCalls, deadlineMs (orologio), maxOutputBytes', () => {
  const root = mk({ 'a.txt': '1', 'b.txt': '2', 'c.txt': '3' });
  const fan = [T('g', 'glob', { pattern: '*.txt' }), T('s', 'stat', { path: { ref: 'f' } }, { each: 'g', as: 'f' })];
  assert.equal(run(plan(fan, { limits: { maxCalls: 4 } }), root).count, 4);
  let err;
  try { run(plan(fan, { limits: { maxCalls: 3 } }), root); } catch (e) { err = e; }
  assert.equal(err.code, 'E_LIMIT_CALLS');
  assert.equal(err.count, 3);
  assert.equal(err.step, 's');
  let t = 0;
  const now = () => (t += 60);
  assert.equal(code(() => run(plan(fan, { limits: { deadlineMs: 100 } }), root, { now })), 'E_DEADLINE');
  const big = plan([T('r', 'readFile', { path: 'a.txt' }), O('l', 'lines', 'r.text')], { limits: { maxOutputBytes: 256 } });
  fs.writeFileSync(path.join(root, 'a.txt'), 'y\n'.repeat(500));
  assert.equal(code(() => run(big, root)), 'E_OUTPUT_TOO_LARGE');
  const tr = run({ ...big, truncate: true }, root);
  assert.ok(Buffer.byteLength(tr.text) <= 256);
  const parsed = JSON.parse(tr.text);
  assert.equal(parsed.truncated, true);
  assert.ok(parsed.bytes > 256 && parsed.head.startsWith('[{"n":1'));
});

test('scadenza su regex bloccata via worker_thread', async () => {
  const root = mk({ 'ev.txt': 'a'.repeat(40) + '!' });
  const p = plan([T('g', 'grep', { pattern: '(a+)+$', path: 'ev.txt' })], { limits: { deadlineMs: 2000 } }); // più dell'avvio del worker su una macchina lenta
  const started = Date.now();
  const r = await runPlan(JSON.stringify(p), { root, logDir: path.join(root, 'log'), useWorker: true });
  assert.equal(r.exitCode, 4);
  assert.equal(JSON.parse(r.stdout).error.code, 'E_DEADLINE');
  assert.ok(Date.now() - started < 5000);
  const line = JSON.parse(fs.readFileSync(path.join(root, 'log', 'calls.jsonl'), 'utf8').trim());
  assert.equal(line.calls, 1);
});

test('runPlan: --expect, errori, exit code, validate', async () => {
  const root = mk({ 'a.txt': 'x' });
  const logDir = path.join(root, 'log');
  const text = JSON.stringify(plan([T('s', 'stat', { path: 'a.txt' })]));
  const ok = await runPlan(text, { root, logDir });
  assert.equal(ok.exitCode, 0);
  assert.equal(ok.outputHash, hashOf(ok.stdout));
  const same = await runPlan(text, { root, logDir, expect: ok.outputHash });
  assert.equal(same.exitCode, 0);
  const wrong = await runPlan(text, { root, logDir, expect: 'deadbeef' });
  assert.equal(wrong.exitCode, 6);
  const e = JSON.parse(wrong.stdout).error;
  assert.equal(e.code, 'E_EXPECT');
  assert.ok(e.message.includes('deadbeef') && e.message.includes(ok.outputHash));
  assert.equal((await runPlan('{nope', { root, logDir })).exitCode, 2);
  assert.equal(JSON.parse((await runPlan('{nope', { root, logDir })).stdout).error.code, 'E_SCHEMA');
  assert.equal((await runPlan('x'.repeat(70000), { root, logDir })).exitCode, 2);
  assert.equal((await runPlan(JSON.stringify(plan([T('s', 'stat', { path: '../a' })])), { root, logDir })).exitCode, 3);
  assert.equal((await runPlan(JSON.stringify(plan([T('s', 'readFile', { path: 'nope' })])), { root, logDir })).exitCode, 5);
  const v = await runPlan(text, { root, logDir: path.join(root, 'nolog'), validateOnly: true });
  assert.equal(v.exitCode, 0);
  assert.ok(!fs.existsSync(path.join(root, 'nolog')));
});

test('log: calls.jsonl una riga per esecuzione, append; runs.jsonl senza contenuti', async () => {
  const root = mk({ 'a.txt': 'segretoXYZ', 'b.txt': 'y' });
  const logDir = path.join(root, 'nested', 'log');
  const p = plan([T('g', 'glob', { pattern: '*.txt' }), T('s', 'readFile', { path: { ref: 'f' } }, { each: 'g', as: 'f' })]);
  const text = JSON.stringify(p);
  await runPlan(text, { root, logDir });
  await runPlan(text, { root, logDir });
  const lines = fs.readFileSync(path.join(logDir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  for (const l of lines) {
    assert.deepEqual(Object.keys(l), ['at', 'calls', 'planHash']);
    assert.equal(l.calls, 3);
    assert.equal(l.planHash, hashOf(canonical(p)));
    assert.ok(Number.isInteger(l.at));
  }
  const runsRaw = fs.readFileSync(path.join(logDir, 'runs.jsonl'), 'utf8');
  assert.ok(!runsRaw.includes('segretoXYZ'));
  const rec = JSON.parse(runsRaw.split('\n')[0]);
  assert.equal(rec.v, 1);
  assert.equal(rec.status, 'ok');
  assert.equal(rec.calls.length, 3);
  assert.deepEqual(Object.keys(rec.calls[0]), ['step', 'tool', 'argsHash', 'resultHash', 'bytes']);
  const failing = JSON.stringify(plan([T('g', 'glob', { pattern: '*.txt' }), T('s', 'stat', { path: { ref: 'f' } }, { each: 'g', as: 'f' })], { limits: { maxCalls: 2 } }));
  await runPlan(failing, { root, logDir });
  const all = fs.readFileSync(path.join(logDir, 'calls.jsonl'), 'utf8').trim().split('\n');
  assert.equal(all.length, 3);
  assert.equal(JSON.parse(all[2]).calls, 2);
});

test('resolveGitDir: cartella, file gitdir, assente', () => {
  const a = mk({ '.git/HEAD': 'ref: refs/heads/m\n', '.git/refs/heads/m': 'abc123\n' });
  assert.equal(resolveGitDir(a).gitDir, path.join(a, '.git'));
  assert.equal(resolveGitDir(a).head, 'abc123');
  const real = mk({ 'g/HEAD': 'f'.repeat(40) + '\n' });
  const b = mk({ '.git': 'gitdir: ' + path.join(real, 'g') + '\n' });
  assert.equal(resolveGitDir(b).gitDir, path.join(real, 'g'));
  assert.equal(resolveGitDir(b).head, 'f'.repeat(40));
  assert.equal(resolveGitDir(mk({})), null);
});

test('CLI: piano da stdin, --validate, --expect, exit code', () => {
  const root = mk({ 'a.txt': 'x', '.git/HEAD': 'ref: refs/heads/m\n' });
  const text = JSON.stringify(plan([T('s', 'stat', { path: 'a.txt' })]));
  const cli = (args, input) => spawnSync(process.execPath, [MODULE, ...args], { cwd: root, input, encoding: 'utf8' });
  const r = cli(['-'], text);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '{"path":"a.txt","size":1,"type":"file"}\n');
  assert.equal(cli(['--validate', '-'], text).status, 0);
  assert.equal(cli(['--expect', hashOf(r.stdout), '-'], text).status, 0);
  assert.equal(cli(['--expect', 'bad', '-'], text).status, 6);
  assert.equal(cli(['-'], '{').status, 2);
  assert.ok(fs.existsSync(path.join(root, '.git', 'claude-routing-work', 'ptc-local', 'calls.jsonl')));
});

test('sorgente: niente eval, new Function, vm, processi figli, rete', () => {
  const src = fs.readFileSync(MODULE, 'utf8');
  assert.ok(!/\beval\s*\(/.test(src));
  assert.ok(!/new\s+Function/.test(src));
  assert.ok(!/['"](node:)?vm['"]/.test(src));
  assert.ok(!/child_process/.test(src));
  assert.ok(!/['"](node:)?(net|http|https|dgram|tls)['"]/.test(src));
  // Deroga (P0.5): l'unica lettura ammessa dell'ambiente e' process.env.CARONTE_PTC_TELEMETRY (interruttore della telemetria).
  assert.deepStrictEqual(envViolations(src), []);
  assert.ok(PtcError);
});

// Rimuove la sola chiave ammessa e cerca ogni altro accesso all'ambiente del processo.
function envViolations(src) {
  const rest = src.replace(/process\.env\.CARONTE_PTC_TELEMETRY\b/g, '');
  const rules = [/process\s*\.\s*env/, /process\s*\[\s*['"`]env['"`]\s*\]/, /=\s*process\s*[;,)]/];
  return rules.filter((re) => re.test(rest)).map(String);
}

test('sorgente: la deroga env ammette solo CARONTE_PTC_TELEMETRY', () => {
  assert.deepStrictEqual(envViolations("x = process.env.CARONTE_PTC_TELEMETRY || ''"), []);
  assert.notDeepStrictEqual(envViolations('x = process.env.ALTRA_CHIAVE'), []);
  assert.notDeepStrictEqual(envViolations('x = process.env.CARONTE_PTC_TELEMETRY_X'), []);
  assert.notDeepStrictEqual(envViolations("x = process['env'].PATH"), []);
  assert.notDeepStrictEqual(envViolations('const { env } = process;'), []);
  assert.notDeepStrictEqual(envViolations('const e = process.env;'), []);
  assert.notDeepStrictEqual(envViolations('process.env.CARONTE_PTC_TELEMETRY; process.env.X'), []);
});

test('validazione: where, sort, aggregati e piano (rami di errore)', () => {
  const base = T('x', 'stat', { path: 'x' });
  const bad = (op, c = 'E_SCHEMA') => assert.equal(code(() => validatePlan(plan([base, op]))), c);
  const ok = (op) => assert.ok(validatePlan(plan([base, op])));
  const f = (where) => O('a', 'filter', 'x', { where });
  const leaf = { field: 'f', cmp: 'eq', value: 1 };
  ok(f({ all: [leaf, { any: [leaf, { field: 'g', cmp: 'in', value: [1] }, { field: 'g', cmp: 'exists', value: true }] }] }));
  bad(f(5));
  bad(f({ all: [] }));
  bad(f({ all: [leaf], extra: 1 }));
  bad(f({ all: [{ all: [{ all: [{ all: [leaf] }] }] }] }));
  bad(f({ field: '', cmp: 'eq', value: 1 }));
  bad(f({ field: 'f', cmp: 'eq' }));
  bad(f({ field: 'f', cmp: 'in', value: 1 }));
  bad(f({ field: 'f', cmp: 'exists', value: 'si' }));
  bad(f({ field: 'f', cmp: 'eq', value: 1, zz: 1 }));
  ok(O('a', 'sort', 'x', { by: [{ field: 'f' }, { field: 'g', order: 'desc' }] }));
  bad(O('a', 'sort', 'x', { by: [] }));
  bad(O('a', 'sort', 'x', { by: 'f' }));
  bad(O('a', 'sort', 'x', { by: ['f'] }));
  bad(O('a', 'sort', 'x', { by: [{ field: 'f', order: 'up' }] }));
  bad(O('a', 'sort', 'x', { by: [{ field: '' }] }));
  bad(O('a', 'sort', 'x', { by: [{ field: 'f', zz: 1 }] }));
  ok(O('a', 'group', 'x', { by: 'f', aggregates: { n: { fn: 'count' }, s: { fn: 'sum', field: 'v' } } }));
  ok(O('a', 'group', 'x', { by: 'f' }));
  bad(O('a', 'group', 'x', { by: '' }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: [] }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { key: { fn: 'count' } } }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { n: 5 } }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { n: { fn: 'avg', field: 'v' } } }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { n: { fn: 'count', zz: 1 } } }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { n: { fn: 'count', field: 'v' } } }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { n: { fn: 'sum' } } }));
  bad(O('a', 'group', 'x', { by: 'f', aggregates: { n: { fn: 'sum', field: '' } } }));
  const top = (p) => assert.equal(code(() => validatePlan(p)), 'E_SCHEMA');
  top(5);
  top({ ...plan([base]), truncate: 'si' });
  top({ version: 1, output: 'x', steps: [] });
  top({ ...plan([base]), steps: 'x', output: 'x' });
  top(plan([T('x', 'stat', { path: 'y'.repeat(70000) })]));
});

test('log: logDir esplicito senza git, nessuna git-dir, HEAD packed e commondir', async () => {
  const text = JSON.stringify(plan([T('s', 'stat', { path: 'a.txt' })]));
  const logDir = path.join(mk({}), 'l');
  const root = mk({ 'a.txt': 'x' });
  await runPlan(text, { root, logDir });
  assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, 'runs.jsonl'), 'utf8').trim()).head, null);
  const git = mk({ 'a.txt': 'x', '.git/HEAD': 'ref: refs/heads/m\n' });
  const logDir2 = path.join(mk({}), 'l');
  await runPlan(text, { root: git, logDir: logDir2 });
  assert.equal(JSON.parse(fs.readFileSync(path.join(logDir2, 'runs.jsonl'), 'utf8').trim()).head, null);
  await runPlan(text, { root });
  assert.ok(!fs.existsSync(path.join(root, '.git')));
  const packed = mk({ '.git/HEAD': 'ref: refs/heads/m\n', '.git/packed-refs': '# pack\n' + 'd'.repeat(40) + ' refs/heads/m\n' });
  assert.equal(resolveGitDir(packed).head, 'd'.repeat(40));
  const missing = mk({ '.git/HEAD': 'ref: refs/heads/zz\n', '.git/packed-refs': 'aaa refs/heads/other\n' });
  assert.equal(resolveGitDir(missing).head, null);
  const empty = mk({ '.git/HEAD': '\n' });
  assert.equal(resolveGitDir(empty).head, null);
  const common = mk({ 'c/refs/heads/m': 'e'.repeat(40) + '\n', 'w/HEAD': 'ref: refs/heads/m\n', 'w/commondir': '../c\n' });
  const wt = mk({ '.git': 'gitdir: ' + path.join(common, 'w') + '\n' });
  assert.equal(resolveGitDir(wt).head, 'e'.repeat(40));
  assert.equal(resolveGitDir(mk({ '.git': 'niente\n' })), null);
});

test('CLI: uso errato, --expect senza valore, file inesistente, piano da file', () => {
  const root = mk({ 'a.txt': 'x', 'p.json': JSON.stringify(plan([T('s', 'stat', { path: 'a.txt' })])) });
  const cli = (args, input) => spawnSync(process.execPath, [MODULE, ...args], { cwd: root, input, encoding: 'utf8' });
  const noArgs = cli([]);
  assert.equal(noArgs.status, 2);
  assert.match(noArgs.stdout, /uso: ptc-local/);
  assert.equal(cli(['--expect']).status, 2);
  assert.equal(cli(['--expect', '-'], '{}').status, 2);
  assert.equal(cli(['nonesiste.json']).status, 2);
  assert.equal(cli(['p.json']).status, 0);
});
