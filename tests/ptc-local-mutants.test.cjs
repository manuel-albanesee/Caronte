'use strict';
// Test mirati ai mutanti sopravvissuti del runner v1 (vedi handoff della fase 01_grammatica).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MODULE = path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs');
const { validatePlan, executePlan, runPlan, applyOp } = require(MODULE);

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-mut-')));
  for (const [name, content] of Object.entries(files || {})) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
function symlinksAllowed() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-mut-symcheck-'));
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
const err = (fn) => { try { fn(); } catch (e) { return e; } return null; };
const code = (fn) => (err(fn) || {}).code || null;
const T = (id, tool, args, more) => ({ id, tool, args, ...more });
const O = (id, op, from, more) => ({ id, op, from, ...more });
const V = (id, values) => ({ id, values });
const tool = (root, name, args, extra) => executePlan(plan([T('a', name, args)], { limits: { maxOutputBytes: 65536 }, ...extra }), { root }).value;
const meta = (root, args) => executePlan(plan([T('a', 'readFile', args), O('p', 'pick', 'a', { fields: ['totalLines', 'truncated'] })]), { root }).value;
const toolErr = (root, name, args) => err(() => executePlan(plan([T('a', name, args)]), { root }));
const bad = (p, c) => assert.equal(code(() => validatePlan(p)), c);

test('cmpStr/compareBy/rank: stabilita sulle parita e ordine tra tipi', () => {
  const items = Array.from({ length: 24 }, (_, i) => ({ k: 'same', i }));
  const r = executePlan(plan([V('a', items), O('s', 'sort', 'a', { by: [{ field: 'k' }] })]), { root: os.tmpdir() }).value;
  assert.deepEqual(r.map((x) => x.i), items.map((x) => x.i));
  const nums = Array.from({ length: 24 }, (_, i) => ({ k: 7, i }));
  const r2 = executePlan(plan([V('a', nums), O('s', 'sort', 'a', { by: [{ field: 'k' }] })]), { root: os.tmpdir() }).value;
  assert.deepEqual(r2.map((x) => x.i), nums.map((x) => x.i));
  const mixed = [{ k: 'b' }, { k: 2 }, { k: null }, { k: { z: 1 } }, { k: 'a' }, { k: 1 }, {}, { k: [1] }, { k: { a: 1 } }];
  const asc = executePlan(plan([V('a', mixed), O('s', 'sort', 'a', { by: [{ field: 'k' }] })]), { root: os.tmpdir() }).value;
  assert.deepEqual(asc, [{ k: 1 }, { k: 2 }, { k: 'a' }, { k: 'b' }, { k: [1] }, { k: { a: 1 } }, { k: { z: 1 } }, { k: null }, {}]);
  const desc = executePlan(plan([V('a', mixed), O('s', 'sort', 'a', { by: [{ field: 'k', order: 'desc' }] })]), { root: os.tmpdir() }).value;
  assert.deepEqual(desc, [{ k: { z: 1 } }, { k: { a: 1 } }, { k: [1] }, { k: 'b' }, { k: 'a' }, { k: 2 }, { k: 1 }, { k: null }, {}]);
  const two = [{ a: 1, b: 2 }, { a: 1, b: 1 }, { a: 0, b: 9 }];
  const t = executePlan(plan([V('a', two), O('s', 'sort', 'a', { by: [{ field: 'a' }, { field: 'b', order: 'desc' }] })]), { root: os.tmpdir() }).value;
  assert.deepEqual(t, [{ a: 0, b: 9 }, { a: 1, b: 2 }, { a: 1, b: 1 }]);
  const present = [{ a: 1 }, { b: 1 }, { a: 2 }, { b: 2 }];
  const p = executePlan(plan([V('a', present), O('s', 'sort', 'a', { by: [{ field: 'a' }] })]), { root: os.tmpdir() }).value;
  assert.deepEqual(p, [{ a: 1 }, { a: 2 }, { b: 1 }, { b: 2 }]);
  const g = executePlan(plan([V('a', [{ k: 'b' }, { k: 'a' }, { k: 'b' }, { k: 'a' }]), O('g', 'group', 'a', { by: 'k', aggregates: { n: { fn: 'count' } } })]), { root: os.tmpdir() }).value;
  assert.deepEqual(g, [{ key: 'a', n: 2 }, { key: 'b', n: 2 }]);
});

test('setKey: proprieta create con tutti i flag attivi', () => {
  const o = applyOp({ op: 'pick', fields: ['a'] }, { a: 1 });
  assert.deepEqual(Object.getOwnPropertyDescriptor(o, 'a'), { value: 1, writable: true, enumerable: true, configurable: true });
});

test('getPath: riferimenti attraverso null e scalari', () => {
  const root = os.tmpdir();
  const m1 = err(() => executePlan(plan([V('a', [null]), T('s', 'stat', { path: { ref: 'a.0.x' } })]), { root }));
  assert.equal(m1.code, 'E_TOOL');
  assert.match(m1.message, /riferimento senza valore: a\.0\.x/);
  const m2 = err(() => executePlan(plan([V('a', ['str']), T('s', 'stat', { path: { ref: 'a.0.length' } })]), { root }));
  assert.match(m2.message, /riferimento senza valore: a\.0\.length/);
  const m3 = err(() => executePlan(plan([V('a', [1]), T('s', 'stat', { path: { ref: 'a.0.toString' } })]), { root }));
  assert.match(m3.message, /riferimento senza valore/);
});

test('validateLimits: estremi e non interi', () => {
  const lim = (l) => () => validatePlan(plan([V('a', [1])], { limits: l }));
  for (const [k, min, max] of [['maxCalls', 1, 200], ['deadlineMs', 100, 30000], ['maxOutputBytes', 256, 65536]]) {
    assert.equal(code(lim({ [k]: min })), null);
    assert.equal(code(lim({ [k]: max })), null);
    assert.equal(code(lim({ [k]: min - 1 })), 'E_SCHEMA');
    assert.equal(code(lim({ [k]: max + 1 })), 'E_SCHEMA');
    assert.equal(code(lim({ [k]: min + 0.5 })), 'E_SCHEMA');
    assert.equal(code(lim({ [k]: String(min) })), 'E_SCHEMA');
  }
  assert.equal(code(lim(5)), 'E_SCHEMA');
  assert.equal(code(lim({ zzz: 1 })), 'E_SCHEMA');
});

test('walkRefs: oggetti ref malformati', () => {
  const s = (ref) => plan([T('a', 'stat', { path: ref })]);
  bad(s({ ref: 'x', extra: 1 }), 'E_SCHEMA');
  bad(s({ ref: 5 }), 'E_SCHEMA');
  bad(s({ ref: '' }), 'E_SCHEMA');
  bad(s({ ref: null }), 'E_SCHEMA');
});

test('checkEach: ogni condizione da sola', () => {
  const base = { id: 'b', tool: 'stat', each: 'a' };
  const mk2 = (more) => plan([V('a', ['x']), { ...base, args: { path: { ref: 'r' } }, as: 'r', ...more }]);
  assert.ok(validatePlan(mk2({})));
  bad(mk2({ as: 5 }), 'E_SCHEMA');
  bad(mk2({ as: 'bad id' }), 'E_SCHEMA');
  bad(mk2({ as: 'a' }), 'E_SCHEMA');
  bad(mk2({ as: 'b' }), 'E_SCHEMA');
  bad(mk2({ each: 5 }), 'E_REF');
  bad(mk2({ each: 'zzz' }), 'E_REF');
});

test('int e take/lines: estremi', () => {
  const t = (n) => plan([V('a', [1]), O('t', 'take', 'a', { n })]);
  assert.ok(validatePlan(t(1000)));
  assert.ok(validatePlan(t(0)));
  bad(t(1001), 'E_SCHEMA');
  bad(t(-1), 'E_SCHEMA');
  const l = (more) => plan([V('a', ['x']), O('l', 'lines', 'a', more)]);
  assert.ok(validatePlan(l({ start: 1e9, end: 1e9 })));
  bad(l({ start: 0 }), 'E_SCHEMA');
  bad(l({ end: 1e9 + 1 }), 'E_SCHEMA');
});

test('validateStep: id non conforme', () => {
  bad(plan([{ id: 5, tool: 'stat', args: { path: 'x' } }]), 'E_SCHEMA');
  bad(plan([{ id: 'Bad id', tool: 'stat', args: { path: 'x' } }]), 'E_SCHEMA');
  bad(plan([{ id: '', tool: 'stat', args: { path: 'x' } }]), 'E_SCHEMA');
  bad(plan([5]), 'E_SCHEMA');
});

function padded(total) {
  const p = plan([V('a', [''])]);
  const base = JSON.stringify(p).length;
  p.steps[0].values[0] = 'x'.repeat(total - base);
  assert.equal(JSON.stringify(p).length, total);
  return p;
}
test('checkPlanShape/parsePlanText: 65536 byte e 50 passi', async () => {
  assert.ok(validatePlan(padded(65536)));
  assert.equal(code(() => validatePlan(padded(65537))), 'E_SCHEMA');
  const steps = (n) => Array.from({ length: n }, (_, i) => V('s' + i, [i]));
  assert.ok(validatePlan(plan(steps(50))));
  bad(plan(steps(51)), 'E_SCHEMA');
  bad({ version: 1, steps: [], output: 'x' }, 'E_SCHEMA');
  const root = mk({});
  const ok = await runPlan(JSON.stringify(padded(65536)), { root, validateOnly: true });
  assert.equal(ok.exitCode, 0);
  const ko = await runPlan(JSON.stringify(padded(65537)), { root, validateOnly: true });
  assert.equal(ko.exitCode, 2);
  assert.match(ko.stdout, /piano oltre 65536 byte/);
  const raw = JSON.stringify(padded(65536)) + ' ';
  assert.equal((await runPlan(raw, { root, validateOnly: true })).exitCode, 2);
});

test('normalizeInput e secure: messaggi e percorsi negati', SYMLINK_SKIP, () => {
  const root = mk({ 'a.txt': 'x', '.git/x': 'y', '.aws/k': 'z' });
  const out = mk({ 'f.txt': 'x' });
  fs.symlinkSync(out, path.join(root, 'out'));
  fs.symlinkSync(path.join(root, '.aws'), path.join(root, 'ok'));
  const st = (p) => toolErr(root, 'stat', { path: p });
  assert.equal(st('').code, 'E_TOOL');
  assert.equal(st(5).code, 'E_TOOL');
  assert.equal(st('/etc/passwd').code, 'E_PATH_DENIED');
  assert.equal(st('a\0b').code, 'E_PATH_DENIED');
  assert.equal(st('C:\\x').code, 'E_PATH_DENIED');
  assert.equal(st('a/../b').code, 'E_PATH_DENIED');
  assert.equal(st('.git/x').message, 'percorso in denylist: .git/x');
  assert.equal(st('out/f.txt').message, 'percorso fuori dalla root: out/f.txt');
  assert.equal(st('ok').message, 'percorso in denylist: ok');
  assert.equal(st('x/.env').code, 'E_PATH_DENIED');
});

test('fsCall: messaggio con codice errno', () => {
  const root = mk({ 'a.txt': 'x' });
  const e = toolErr(root, 'listDir', { path: 'a.txt' });
  assert.equal(e.code, 'E_TOOL');
  assert.equal(e.message, 'directory non leggibile: ENOTDIR');
  assert.equal(toolErr(root, 'readFile', { path: 'nope' }).message, 'file assente: ENOENT');
});

test('glob: token, caratteri speciali e pattern non validi', () => {
  const root = mk({ 'a.txt': '', 'axb': '', 'ab': '', 'a+b': '', 'd/e.txt': '', 'd/f/g.txt': '', 'x1': '', 'x12': '', '.hid': '' });
  const g = (pattern, extra) => tool(root, 'glob', { pattern, ...extra }).matches;
  assert.deepEqual(g('a*b'), ['a+b', 'ab', 'axb']);
  assert.deepEqual(g('a?b'), ['a+b', 'axb']);
  assert.deepEqual(g('a+b'), ['a+b']);
  assert.deepEqual(g('x?'), ['x1']);
  assert.deepEqual(g('*.txt'), ['a.txt']);
  assert.deepEqual(g('**/*.txt'), ['a.txt', 'd/e.txt', 'd/f/g.txt']);
  assert.deepEqual(g('d/**'), ['d/e.txt', 'd/f/g.txt']);
  assert.deepEqual(g('d/**/g.txt'), ['d/f/g.txt']);
  assert.deepEqual(g('**x1'), ['x1']);
  assert.deepEqual(g('a.txt'), ['a.txt']);
  assert.deepEqual(g('axc'), []);
  for (const p of ['', 5, 'a'.repeat(201)]) assert.equal(toolErr(root, 'glob', { pattern: p }).code, 'E_TOOL');
  assert.equal(toolErr(root, 'glob', { pattern: 'a'.repeat(201) }).message, 'pattern glob non valido');
  assert.deepEqual(g('a'.repeat(200)), []);
});

test('dirEntries/isRegularInside/matchFiles/stat/listDir', SYMLINK_SKIP, () => {
  const root = mk({ 'a.txt': 'abc', 'sub/in.txt': 'hello', '.git/x': 'h', 'node_modules/m': '1' });
  const out = mk({ 'f.txt': 'x' });
  fs.symlinkSync(path.join(root, 'a.txt'), path.join(root, 'sub', 'lnk'));
  fs.symlinkSync(path.join(root, 'sub', 'nowhere'), path.join(root, 'sub', 'dangling'));
  fs.symlinkSync(path.join(root, 'sub'), path.join(root, 'dirlink'));
  fs.symlinkSync(out, path.join(root, 'sub', 'esc'));
  const ls = tool(root, 'listDir', { path: 'sub' });
  assert.equal(ls.path, 'sub');
  assert.deepEqual(ls.entries.map((e) => [e.name, e.type]), [['dangling', 'symlink'], ['in.txt', 'file'], ['lnk', 'symlink']].filter((x) => x[0] !== 'dangling' || true));
  assert.equal(ls.entries.find((e) => e.name === 'in.txt').size, 5);
  assert.equal(ls.truncated, false);
  const top = tool(root, 'listDir', { path: '.' });
  assert.equal(top.path, '.');
  assert.deepEqual(top.entries.map((e) => e.name), ['a.txt', 'dirlink', 'sub']);
  assert.equal(top.entries[2].type, 'dir');
  const gl = tool(root, 'glob', { pattern: '**' });
  assert.deepEqual(gl.matches, ['a.txt', 'sub/in.txt', 'sub/lnk']);
  assert.equal(gl.truncated, false);
  const single = tool(root, 'glob', { path: 'a.txt', pattern: 'zzz' });
  assert.deepEqual(single, { matches: ['a.txt'], truncated: false });
  assert.deepEqual(tool(root, 'stat', { path: 'sub' }), { path: 'sub', type: 'dir', size: 0 });
  assert.deepEqual(tool(root, 'stat', { path: 'a.txt' }), { path: 'a.txt', type: 'file', size: 3 });
  assert.deepEqual(tool(root, 'stat', { path: 'nope' }), { path: 'nope', exists: false });
});

test('capList e walkFiles: tetti MAX_LIST e MAX_WALK', () => {
  const root = mk({});
  for (let i = 0; i < 1001; i += 1) fs.writeFileSync(path.join(root, 'f' + String(i).padStart(4, '0')), '');
  const l = tool(root, 'listDir', { path: '.' });
  assert.equal(l.entries.length, 1000);
  assert.equal(l.entries[0].name, 'f0000');
  assert.equal(l.truncated, true);
  const g = tool(root, 'glob', { pattern: 'f*' });
  assert.equal(g.matches.length, 1000);
  assert.equal(g.matches[0], 'f0000');
  assert.equal(g.truncated, true);
  fs.unlinkSync(path.join(root, 'f1000'));
  const l2 = tool(root, 'listDir', { path: '.' });
  assert.equal(l2.entries.length, 1000);
  assert.equal(l2.truncated, false);
  assert.equal(tool(root, 'glob', { pattern: 'f*' }).truncated, false);
});

test('grep: capList e truncated', () => {
  const root = mk({});
  fs.writeFileSync(path.join(root, 'a.txt'), Array.from({ length: 1001 }, () => 'hit').join('\n'));
  const r = tool(root, 'grep', { pattern: 'hit', path: 'a.txt' });
  assert.equal(r.matches.length, 1000);
  assert.equal(r.matches[0].line, 1);
  assert.equal(r.truncated, true);
  fs.writeFileSync(path.join(root, 'b.txt'), 'hit\n');
  const r2 = tool(root, 'grep', { pattern: 'hit', path: 'b.txt' });
  assert.equal(r2.truncated, false);
  assert.deepEqual(r2.matches, [{ path: 'b.txt', line: 1, text: 'hit' }]);
});

test('walkFiles: MAX_WALK a 20000 file', () => {
  const root = mk({});
  fs.mkdirSync(path.join(root, 'd'));
  for (let i = 0; i < 20000; i += 1) fs.writeFileSync(path.join(root, 'd', 'f' + i), '');
  const r = tool(root, 'glob', { pattern: 'd/f0' });
  assert.deepEqual(r, { matches: ['d/f0'], truncated: false });
  fs.writeFileSync(path.join(root, 'd', 'extra'), '');
  const r2 = tool(root, 'glob', { pattern: 'd/f0' });
  assert.equal(r2.truncated, true);
});

test('readFile: intervalli, limiti dimensione e messaggi', () => {
  const root = mk({ 'a.txt': 'l1\nl2\nl3\n', 'd/x': '' });
  const rf = (a) => tool(root, 'readFile', { path: 'a.txt', ...a });
  assert.deepEqual(rf({}), { path: 'a.txt', text: 'l1\nl2\nl3', startLine: 1, endLine: 3, totalLines: 3, truncated: false });
  assert.equal(rf({ startLine: 2 }).text, 'l2\nl3');
  assert.equal(rf({ startLine: 2, endLine: 2 }).text, 'l2');
  assert.equal(rf({ startLine: 1, endLine: 1 }).text, 'l1');
  assert.equal(rf({ endLine: 99 }).endLine, 3);
  assert.equal(rf({ startLine: 5 }).text, '');
  for (const a of [{ startLine: 0 }, { endLine: 0 }, { startLine: 1.5 }, { endLine: -1 }, { startLine: '1' }]) {
    const e = toolErr(root, 'readFile', { path: 'a.txt', ...a });
    assert.equal(e.code, 'E_TOOL');
    assert.equal(e.message, 'startLine/endLine non validi');
  }
  assert.equal(toolErr(root, 'readFile', { path: 'd' }).message, "non e' un file: d");
  fs.writeFileSync(path.join(root, 'big'), 'x'.repeat(262144));
  assert.equal(meta(root, { path: 'big', startLine: 1, endLine: 1 }).totalLines, 1);
  fs.writeFileSync(path.join(root, 'big'), 'x'.repeat(262145));
  assert.equal(toolErr(root, 'readFile', { path: 'big' }).message, 'file oltre la dimensione massima: big');
  assert.equal(meta(root, { path: 'big', startLine: 1 }).totalLines, 1);
  assert.equal(meta(root, { path: 'big', endLine: 1 }).totalLines, 1);
  fs.writeFileSync(path.join(root, 'huge'), 'x'.repeat(1048576));
  assert.equal(meta(root, { path: 'huge', startLine: 1 }).truncated, false);
  fs.writeFileSync(path.join(root, 'huge'), 'x'.repeat(1048577));
  assert.equal(meta(root, { path: 'huge', startLine: 1 }).truncated, true);
});

test('grep: regex, maxPerFile e limite di dimensione', () => {
  const root = mk({ 'a.txt': 'hit\nhit\nhit\n' });
  const gr = (a) => tool(root, 'grep', { path: 'a.txt', ...a }).matches;
  assert.equal(gr({ pattern: 'hit' }).length, 3);
  assert.equal(gr({ pattern: 'hit', maxPerFile: 1 }).length, 1);
  assert.equal(gr({ pattern: 'hit', maxPerFile: 2 }).length, 2);
  for (const per of [0, 1.5, 1000001, -1]) assert.equal(toolErr(root, 'grep', { path: 'a.txt', pattern: 'hit', maxPerFile: per }).message, 'maxPerFile non valido');
  assert.equal(code(() => executePlan(plan([T('a', 'grep', { pattern: 'hit', path: 'a.txt', maxPerFile: 1000000 })]), { root })), null);
  for (const p of ['', 5]) assert.equal(toolErr(root, 'grep', { path: 'a.txt', pattern: p }).code, 'E_TOOL');
  assert.equal(toolErr(root, 'grep', { path: 'a.txt', pattern: 'a'.repeat(201) }).code, 'E_TOOL');
  assert.deepEqual(gr({ pattern: 'a'.repeat(200) }), []);
  assert.equal(toolErr(root, 'grep', { path: 'a.txt', pattern: '(' }).message, 'regex non valida');
  assert.equal(toolErr(root, 'grep', { pattern: 'hit' }).message, 'grep richiede path o glob');
  fs.writeFileSync(path.join(root, 'edge'), 'hit' + 'x'.repeat(262144 - 3));
  assert.equal(tool(root, 'grep', { path: 'edge', pattern: 'hit' }).matches.length, 1);
  fs.writeFileSync(path.join(root, 'edge'), 'hit' + 'x'.repeat(262144 - 2));
  assert.equal(tool(root, 'grep', { path: 'edge', pattern: 'hit' }).matches.length, 0);
  fs.writeFileSync(path.join(root, 'bin'), 'hit\0');
  assert.equal(tool(root, 'grep', { path: 'bin', pattern: 'hit' }).matches.length, 0);
});

test('icmStatus: reason mantenuta e stage', () => {
  const root = mk({ 'c.md': 'c', 'run.json': JSON.stringify({ version: 1, runId: 'r1', stages: [{ id: 's1', contract: 'c.md', inputs: [], outputs: ['o.txt'], dependsOn: [], verify: { command: 'node', args: ['-v'] } }] }) });
  const r = tool(root, 'icmStatus', { run: 'run.json' });
  assert.deepEqual(r, { runId: 'r1', next: 's1', stages: [{ id: 's1', ok: false, reason: 'mai verificata' }] });
});

test('asList: each su glob/listDir, oggetti non liste', () => {
  const root = mk({ 'a.txt': 'x', 'b.txt': 'y' });
  const e = (src) => executePlan(plan([T('l', src[0], src[1]), T('s', 'stat', { path: { ref: 'p' } }, { each: 'l', as: 'p' })]), { root });
  assert.equal(e(['glob', { pattern: '*.txt' }]).count, 3);
  const ld = err(() => e(['listDir', { path: '.' }]));
  assert.equal(ld.code, 'E_TOOL');
  const nl = err(() => executePlan(plan([T('l', 'stat', { path: 'a.txt' }), T('s', 'stat', { path: 'a.txt' }, { each: 'l', as: 'p' })]), { root }));
  assert.equal(nl.message, 'each: serve una lista');
  const cnt = (v) => executePlan(plan([V('a', [v]), O('x', 'pick', 'a', { fields: ['q'] }), O('c', 'count', 'x')]), { root }).value;
  assert.equal(cnt({}), 1);
  const nolist = err(() => executePlan(plan([V('a', [1]), O('o', 'take', 'a.0', { n: 1 })]), { root }));
  assert.equal(nolist.message, 'take: serve una lista');
  assert.deepEqual(executePlan(plan([T('l', 'listDir', { path: '.' }), O('t', 'take', 'l', { n: 5 }), O('n', 'pick', 't', { fields: ['name'] })]), { root }).value, [{ name: 'a.txt' }, { name: 'b.txt' }]);
});

test('where: sameType e confronti', () => {
  const root = os.tmpdir();
  const f = (where, items) => executePlan(plan([V('a', items), O('f', 'filter', 'a', { where })]), { root }).value;
  assert.deepEqual(f({ field: 'x', cmp: 'eq', value: null }, [{ x: null }, { x: 0 }, {}]), []);
  assert.deepEqual(f({ field: 'x', cmp: 'eq', value: 1 }, [{ x: 1 }, { x: '1' }]), [{ x: 1 }]);
  assert.deepEqual(f({ field: 'x', cmp: 'ne', value: 1 }, [{ x: 1 }, { x: '1' }, { x: 2 }]), [{ x: 2 }]);
  assert.deepEqual(f({ field: 'x', cmp: 'gt', value: 1 }, [{ x: 2 }, { x: '9' }, { x: null }]), [{ x: 2 }]);
});

test('checkClock: confronto stretto sulla scadenza', () => {
  const root = os.tmpdir();
  const mkNow = (later) => { let n = 0; return () => (n++ === 0 ? 0 : later); };
  const p = plan([V('a', [1])], { limits: { deadlineMs: 100 } });
  assert.deepEqual(executePlan(p, { root, now: mkNow(100) }).value, [1]);
  const e = err(() => executePlan(p, { root, now: mkNow(101) }));
  assert.equal(e.code, 'E_DEADLINE');
  assert.equal(e.message, 'superato deadlineMs (100)');
  assert.equal(e.step, 'a');
});

test('renderOutput: limite esatto e troncamento', () => {
  const root = os.tmpdir();
  const lim = { limits: { maxOutputBytes: 256 } };
  const s = (n, extra) => executePlan(plan([V('a', ['x'.repeat(n)]), O('b', 'take', 'a', { n: 1 }), O('c', 'flatten', 'a')], { ...lim, ...extra }), { root });
  assert.ok(s);
  const direct = (str, extra) => executePlan({ version: 1, steps: [V('v', [str]), O('t', 'take', 'v', { n: 1 }), O('u', 'unique', 't')], output: 'u', ...lim, ...extra }, { root });
  void direct;
  const one = (str, extra) => executePlan({ version: 1, steps: [V('v', [str]), O('l', 'lines', 'v.0')], output: 'v', ...lim, ...extra }, { root });
  const exact = one('x'.repeat(251)), text = exact.text;
  assert.equal(Buffer.byteLength(text), 256);
  const over = err(() => one('x'.repeat(252)));
  assert.equal(over.code, 'E_OUTPUT_TOO_LARGE');
  assert.match(over.message, /output di 257 byte oltre maxOutputBytes 256/);
  const tr = one('a'.repeat(1000), { truncate: true }).value;
  assert.equal(tr.truncated, true);
  assert.equal(tr.bytes, Buffer.byteLength(JSON.stringify(['a'.repeat(1000)])) + 1);
  assert.equal(tr.head, JSON.stringify(['a'.repeat(1000)]).slice(0, 192));
  const mb = 'é'.repeat(600);
  const full = JSON.stringify([mb]), t2 = one(mb, { truncate: true }).value;
  assert.ok(full.startsWith(t2.head));
  assert.ok(Buffer.byteLength(t2.head) <= 192 && Buffer.byteLength(t2.head) >= 190);
  assert.ok(!t2.head.includes('\ufffd'));
});

test('runStep/executePlan: errori con step e E_INTERNAL', () => {
  const root = mk({ 'a.txt': 'x' });
  const e = err(() => executePlan(plan([V('v', [1]), T('boom', 'stat', { path: '/abs' })]), { root }));
  assert.equal(e.code, 'E_PATH_DENIED');
  assert.equal(e.step, 'boom');
  assert.equal(err(() => executePlan(plan([V('v', [1]), O('c', 'count', 'v'), O('n', 'lines', 'c')]), { root })).step, 'n');
  const i = err(() => executePlan(plan([T('a', 'stat', { path: 'a.txt' })]), { root, onCall: () => { throw new TypeError('boom'); } }));
  assert.equal(i.code, 'E_INTERNAL');
  assert.equal(i.message, 'boom');
  assert.equal(i.calls.length, 0);
  assert.equal(i.count, 1);
});

test('runPlan: errori, exit code, log e worker', async () => {
  const root = mk({ 'a.txt': 'x' });
  const logDir = path.join(root, 'log');
  const rec = (f) => fs.readFileSync(path.join(logDir, f), 'utf8').trim().split('\n').map(JSON.parse);
  const r = await runPlan(JSON.stringify(plan([T('s', 'stat', { path: '/abs' })])), { root, logDir });
  assert.equal(r.exitCode, 3);
  assert.deepEqual(JSON.parse(r.stdout).error, { code: 'E_PATH_DENIED', message: 'percorso assoluto o con byte nulli', step: 's' });
  const sch = await runPlan('{', { root, logDir });
  assert.equal(sch.exitCode, 2);
  assert.equal(JSON.parse(sch.stdout).error.step, null);
  const runs = rec('runs.jsonl');
  assert.equal(runs[0].outputBytes, 0);
  assert.equal(runs[0].status, 'E_PATH_DENIED');
  assert.ok(runs[0].durationMs >= 0 && runs[0].durationMs < 5000);
  assert.equal(rec('calls.jsonl')[0].calls, 1);
  const boom = await runPlan(JSON.stringify(plan([V('v', [1])])), { root, logDir, now: () => { throw new TypeError('kaput'); } });
  assert.equal(boom.exitCode, 1);
  const err2 = JSON.parse(boom.stdout).error;
  assert.equal(err2.code, 'E_INTERNAL');
  assert.equal(err2.message, 'kaput');
  const last = rec('runs.jsonl').pop();
  assert.deepEqual(last.calls, []);
  assert.equal(rec('calls.jsonl').pop().calls, 0);
  const w = await runPlan(JSON.stringify(plan([T('s', 'stat', { path: 'a.txt' })])), { root, logDir, useWorker: true });
  assert.equal(w.exitCode, 0);
  assert.equal(w.stdout, '{"path":"a.txt","size":1,"type":"file"}\n');
  const wf = await runPlan(JSON.stringify(plan([T('s', 'stat', { path: '/abs' })])), { root, logDir, useWorker: true });
  assert.equal(wf.exitCode, 3);
});

test('CLI: --validate, --expect e uso', () => {
  const root = mk({ 'a.txt': 'x' });
  const p = JSON.stringify(plan([T('s', 'stat', { path: 'a.txt' })]));
  const cli = (args, input) => spawnSync(process.execPath, [MODULE, ...args], { cwd: root, input, encoding: 'utf8' });
  const v = cli(['--validate', '-'], p);
  assert.equal(v.status, 0);
  assert.equal(v.stdout, '{"valid":true}\n');
  const r = cli(['-'], p);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '{"path":"a.txt","size":1,"type":"file"}\n');
  assert.equal(cli(['--expect', '0'.repeat(64), '-'], p).status, 6);
  assert.equal(cli(['--expect'], p).status, 2);
  assert.equal(cli([], p).status, 2);
});
