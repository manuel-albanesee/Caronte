#!/usr/bin/env node
'use strict';
// PTC locale: interprete di un piano JSON dichiarativo, solo lettura, deterministico.
// Il piano non e' codice: nessuna valutazione dinamica, nessun processo figlio, nessuna rete.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const ID = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;
const LIMITS = { maxCalls: [1, 200, 50], deadlineMs: [100, 30000, 10000], maxOutputBytes: [256, 65536, 16384] };
const MAX_PLAN = 65536, MAX_STEPS = 50, MAX_LIST = 1000, FILE_MAX = 262144, FILE_HARD = 1048576, MAX_WALK = 20000, MAX_PATTERN = 200;
const EXIT = { E_SCHEMA: 2, E_REF: 2, E_PATH_DENIED: 3, E_LIMIT_CALLS: 4, E_DEADLINE: 4, E_OUTPUT_TOO_LARGE: 4, E_TOOL: 5, E_EXPECT: 6, E_INCOMPLETE: 7, E_LIMIT: 4 };
const cov = require('./coverage.cjs');
// Registra una causa di incompletezza nel collettore della chiamata (no-op senza collettore).
const note = (ctx, cause, n = 1) => { if (ctx && ctx.cov) cov.add(ctx.cov, cause, n); };

class PtcError extends Error {
  constructor(code, message, step = null) { super(message); this.code = code; this.step = step; }
}
const fail = (code, message, step = null) => { throw new PtcError(code, message, step); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---------- canonicalizzazione e hash ----------
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (isObj(v)) {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort(cmpStr);
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}
const hashOf = sha;
function setKey(o, k, v) { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); }
function getPath(value, p) {
  let cur = value;
  for (const k of String(p).split('.')) {
    if (cur === null || typeof cur !== 'object' || !has(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
}

// ---------- validazione ----------
function onlyKeys(obj, allowed, where, step = null) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail('E_SCHEMA', `campo ignoto "${k}" in ${where}`, step);
}
function validateLimits(raw) {
  if (raw !== undefined && !isObj(raw)) fail('E_SCHEMA', 'limits deve essere un oggetto');
  const r = raw || {}, out = {};
  onlyKeys(r, Object.keys(LIMITS), 'limits');
  for (const [k, [min, max, def]] of Object.entries(LIMITS)) {
    const v = r[k] === undefined ? def : r[k];
    if (!Number.isInteger(v) || v < min || v > max) fail('E_SCHEMA', `limits.${k} fuori dall'intervallo ${min}..${max}`);
    out[k] = v;
  }
  return out;
}
function walkRefs(value, visit) {
  if (Array.isArray(value)) return value.forEach((v) => walkRefs(v, visit));
  if (!isObj(value)) return undefined;
  if (has(value, 'ref')) {
    if (Object.keys(value).length !== 1 || typeof value.ref !== 'string' || !value.ref) fail('E_SCHEMA', 'riferimento non valido');
    return visit(value.ref);
  }
  return Object.values(value).forEach((v) => walkRefs(v, visit));
}
const TOOL_ARGS = {
  listDir: { path: 1 }, glob: { pattern: 1, path: 0 }, readFile: { path: 1, startLine: 0, endLine: 0 },
  grep: { pattern: 1, path: 0, glob: 0, maxPerFile: 0 }, stat: { path: 1 }, icmStatus: { run: 1 },
};
function checkToolArgs(step) {
  const spec = TOOL_ARGS[step.tool];
  if (!isObj(step.args)) fail('E_SCHEMA', 'args deve essere un oggetto', step.id);
  onlyKeys(step.args, Object.keys(spec), `args di ${step.id}`, step.id);
  for (const [k, req] of Object.entries(spec)) if (req && !has(step.args, k)) fail('E_SCHEMA', `args.${k} obbligatorio`, step.id);
}
function checkEach(step, seen) {
  if (has(step, 'each') !== has(step, 'as')) fail('E_SCHEMA', 'each e as vanno insieme', step.id);
  if (!has(step, 'each')) return new Set(seen);
  if (typeof step.as !== 'string' || !ID.test(step.as) || seen.has(step.as) || step.as === step.id) fail('E_SCHEMA', 'as non valido', step.id);
  if (typeof step.each !== 'string' || !seen.has(step.each)) fail('E_REF', `each verso id sconosciuto o successivo: ${step.each}`, step.id);
  return new Set([...seen, step.as]);
}
const LITERAL_REF = /^\$\{([A-Za-z_][\w-]*)\}$/;
function walkStrings(value, visit) {
  if (typeof value === 'string') return visit(value);
  if (Array.isArray(value)) return value.forEach((v) => walkStrings(v, visit));
  if (!isObj(value) || has(value, 'ref')) return undefined;
  return Object.values(value).forEach((v) => walkStrings(v, visit));
}
// Una stringa uguale a "${id}" con id in scope e quasi certamente un riferimento mancato: va scritto {"ref":"id"}.
function checkLiteralRefs(args, scope, stepId) {
  walkStrings(args, (s) => {
    const m = LITERAL_REF.exec(s);
    if (m && scope.has(m[1])) fail('E_REF', `stringa letterale "${s}": per riferire il passo "${m[1]}" usa {"ref":"${m[1]}"}`, stepId);
  });
}
function validateToolStep(step, seen) {
  onlyKeys(step, ['id', 'tool', 'args', 'each', 'as'], `passo ${step.id}`, step.id);
  if (!has(TOOL_ARGS, step.tool)) fail('E_SCHEMA', `tool fuori whitelist: ${step.tool}`, step.id);
  checkToolArgs(step);
  const scope = checkEach(step, seen);
  walkRefs(step.args, (ref) => { if (!scope.has(ref.split('.')[0])) fail('E_REF', `riferimento sconosciuto o successivo: ${ref}`, step.id); });
  checkLiteralRefs(step.args, scope, step.id);
}
const CMPS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'startsWith', 'endsWith', 'exists'];
const isName = (v) => typeof v === 'string' && v !== '';
function checkWhereGroup(p, group, depth, id) {
  if (Object.keys(p).length !== 1 || !Array.isArray(p[group]) || !p[group].length) fail('E_SCHEMA', 'where: gruppo non valido', id);
  p[group].forEach((q) => checkWhere(q, depth + 1, id));
}
function checkWhereValue(p, id) {
  if (p.cmp === 'in' && !Array.isArray(p.value)) fail('E_SCHEMA', 'where.in vuole una lista', id);
  if (p.cmp === 'exists' && typeof p.value !== 'boolean') fail('E_SCHEMA', 'where.exists vuole un booleano', id);
}
function checkWhereLeaf(p, id) {
  onlyKeys(p, ['field', 'cmp', 'value'], 'where', id);
  if (!isName(p.field) || !CMPS.includes(p.cmp) || !has(p, 'value')) fail('E_SCHEMA', 'where: field, cmp o value non validi', id);
  checkWhereValue(p, id);
}
function checkWhere(p, depth, id) {
  if (!isObj(p) || depth > 3) fail('E_SCHEMA', 'where non valido o troppo annidato', id);
  const group = has(p, 'all') ? 'all' : has(p, 'any') ? 'any' : null;
  if (group) checkWhereGroup(p, group, depth, id);
  else checkWhereLeaf(p, id);
}
function checkSortEntry(b, id) {
  if (!isObj(b)) fail('E_SCHEMA', 'sort.by: voce non valida', id);
  onlyKeys(b, ['field', 'order'], 'sort.by', id);
  if (!isName(b.field) || (b.order !== undefined && b.order !== 'asc' && b.order !== 'desc')) fail('E_SCHEMA', 'sort.by: field o order non validi', id);
}
function checkSortBy(by, id) {
  if (!Array.isArray(by) || !by.length) fail('E_SCHEMA', 'sort.by non valido', id);
  for (const b of by) checkSortEntry(b, id);
}
const AGGS = ['count', 'sum', 'min', 'max', 'first'];
function checkAggregate(name, a, id) {
  if (name === 'key' || !isObj(a) || !AGGS.includes(a.fn)) fail('E_SCHEMA', `aggregato non valido: ${name}`, id);
  onlyKeys(a, ['fn', 'field'], 'aggregates', id);
  if ((a.fn === 'count') === has(a, 'field') || (a.fn !== 'count' && !isName(a.field))) fail('E_SCHEMA', `aggregato ${name}: field non coerente`, id);
}
function checkAggregates(aggs, id) {
  if (!isObj(aggs)) fail('E_SCHEMA', 'group.aggregates non valido', id);
  for (const [name, a] of Object.entries(aggs)) checkAggregate(name, a, id);
}
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const OP_SPECS = {
  filter: { keys: ['where'], check: (s) => checkWhere(s.where, 1, s.id) },
  pick: { keys: ['fields'], check: (s) => { if (!Array.isArray(s.fields) || !s.fields.every(isName)) fail('E_SCHEMA', 'pick.fields non valido', s.id); } },
  sort: { keys: ['by'], check: (s) => checkSortBy(s.by, s.id) },
  unique: { keys: ['field'], check: (s) => { if (has(s, 'field') && !isName(s.field)) fail('E_SCHEMA', 'unique.field non valido', s.id); } },
  group: { keys: ['by', 'aggregates'], check: (s) => { if (!isName(s.by)) fail('E_SCHEMA', 'group.by non valido', s.id); checkAggregates(s.aggregates === undefined ? {} : s.aggregates, s.id); } },
  count: { keys: [], check: () => {} },
  take: { keys: ['n'], check: (s) => { if (!int(s.n, 0, MAX_LIST)) fail('E_SCHEMA', 'take.n fuori intervallo 0..1000', s.id); } },
  flatten: { keys: [], check: () => {} },
  concat: { keys: [], check: () => {} },
  lines: { keys: ['start', 'end'], check: (s) => { for (const k of ['start', 'end']) if (has(s, k) && !int(s[k], 1, 1e9)) fail('E_SCHEMA', `lines.${k} non valido`, s.id); } },
};
const MAX_VALUES = 200;
function checkFromRef(ref, seen, id) {
  if (typeof ref !== 'string' || !seen.has(ref.split('.')[0])) fail('E_REF', `from verso id sconosciuto o successivo: ${ref}`, id);
}
function checkFrom(step, seen) {
  if (step.op !== 'concat') {
    if (Array.isArray(step.from)) fail('E_SCHEMA', 'from come lista e ammesso solo per concat', step.id);
    return checkFromRef(step.from, seen, step.id);
  }
  if (!Array.isArray(step.from) || !step.from.length) fail('E_SCHEMA', 'concat.from deve essere una lista non vuota', step.id);
  for (const ref of step.from) {
    if (typeof ref !== 'string') fail('E_SCHEMA', 'concat.from: riferimento non valido', step.id);
    checkFromRef(ref, seen, step.id);
  }
  return undefined;
}
function validateOpStep(step, seen) {
  if (!has(OP_SPECS, step.op)) fail('E_SCHEMA', `op fuori whitelist: ${step.op}`, step.id);
  const spec = OP_SPECS[step.op];
  onlyKeys(step, ['id', 'op', 'from', ...spec.keys], `passo ${step.id}`, step.id);
  checkFrom(step, seen);
  spec.check(step);
}
function validateValuesStep(step) {
  onlyKeys(step, ['id', 'values'], `passo ${step.id}`, step.id);
  if (!Array.isArray(step.values) || !step.values.length || step.values.length > MAX_VALUES) fail('E_SCHEMA', `values: lista da 1 a ${MAX_VALUES} elementi`, step.id);
}
function validateStepKind(step, seen) {
  if (has(step, 'values')) {
    if (has(step, 'tool') || has(step, 'op')) fail('E_SCHEMA', 'values non si combina con tool o op', step.id);
    validateValuesStep(step);
  } else {
    if (has(step, 'tool') === has(step, 'op')) fail('E_SCHEMA', 'un passo ha tool oppure op', step.id);
    if (has(step, 'tool')) validateToolStep(step, seen); else validateOpStep(step, seen);
  }
}
function validateStep(step, seen) {
  if (!isObj(step)) fail('E_SCHEMA', 'passo non valido');
  if (typeof step.id !== 'string' || !ID.test(step.id)) fail('E_SCHEMA', 'id di passo non conforme');
  if (seen.has(step.id)) fail('E_SCHEMA', `id duplicato: ${step.id}`, step.id);
  validateStepKind(step, seen);
  seen.add(step.id);
}
function checkBoolFlags(plan) {
  if (has(plan, 'preview') && typeof plan.preview !== 'boolean') fail('E_SCHEMA', 'preview deve essere booleano');
  if (has(plan, 'truncate') && typeof plan.truncate !== 'boolean') fail('E_SCHEMA', 'truncate deve essere booleano');
}
function checkPlanShape(plan) {
  if (!isObj(plan)) fail('E_SCHEMA', 'il piano deve essere un oggetto');
  onlyKeys(plan, ['version', 'limits', 'steps', 'output', 'truncate', 'preview'], 'piano');
  if (plan.version !== 1) fail('E_SCHEMA', 'version deve valere 1');
  checkBoolFlags(plan);
  if (!Array.isArray(plan.steps) || !plan.steps.length || plan.steps.length > MAX_STEPS) fail('E_SCHEMA', `steps: da 1 a ${MAX_STEPS} passi`);
  if (Buffer.byteLength(JSON.stringify(plan)) > MAX_PLAN) fail('E_SCHEMA', 'piano oltre 65536 byte');
}
function validatePlan(plan, extraIds = []) {
  checkPlanShape(plan);
  const limits = validateLimits(plan.limits), seen = new Set(extraIds);
  for (const s of plan.steps) validateStep(s, seen);
  if (typeof plan.output !== 'string' || !seen.has(plan.output)) fail('E_REF', 'output verso id sconosciuto');
  return { plan, limits, truncate: plan.truncate === true, preview: plan.preview === true };
}

// ---------- sicurezza dei percorsi ----------
const DENY_NAMES = new Set(['.git', 'node_modules', '.npmrc', '.netrc', '.pypirc', '.git-credentials', '.docker', '.aws', '.ssh', '.gnupg',
  'caronte-routing', 'caronte-telemetry', 'claude-routing-work']);
const DENY_RES = [/^\.env(\..*)?$/, /\.(pem|key|p12|pfx|kdbx)$/, /^id_(rsa|dsa|ecdsa|ed25519)/, /^credentials/, /^secrets/];
function isDeniedName(name) {
  const n = name.toLowerCase();
  return DENY_NAMES.has(n) || DENY_RES.some((re) => re.test(n));
}
const isDenied = (segs) => segs.some(isDeniedName);
const denied = (msg) => fail('E_PATH_DENIED', msg);
function inside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}
function normalizeInput(input) {
  if (typeof input !== 'string' || input === '') fail('E_TOOL', 'percorso non valido');
  if (input.includes('\0') || path.isAbsolute(input) || path.win32.isAbsolute(input)) denied('percorso assoluto o con byte nulli');
  const segs = input.split(/[\\/]/).filter((s) => s && s !== '.');
  if (segs.includes('..')) denied('segmento ".." non ammesso');
  if (isDenied(segs)) denied('percorso in denylist: ' + segs.join('/'));
  return segs;
}
function secure(ctx, input) {
  const segs = normalizeInput(input);
  const abs = path.join(ctx.root, ...segs);
  let existing = abs;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  const full = path.join(fs.realpathSync(existing), path.relative(existing, abs));
  if (!inside(ctx.root, full)) denied('percorso fuori dalla root: ' + segs.join('/'));
  if (isDenied(path.relative(ctx.root, full).split(path.sep))) denied('percorso in denylist: ' + segs.join('/'));
  return { rel: segs.join('/'), abs: full };
}
const trySecure = (ctx, rel) => { try { return secure(ctx, rel); } catch (e) { if (e.code === 'E_PATH_DENIED') return null; throw e; } };

// ---------- tool ----------
const normText = (s) => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
function splitLines(t) {
  if (t === '') return [];
  const l = t.split('\n');
  if (l[l.length - 1] === '') l.pop();
  return l;
}
const toolErr = (msg) => fail('E_TOOL', msg);
function fsCall(fn, what) {
  try { return fn(); } catch (e) { if (e instanceof PtcError) throw e; return toolErr(`${what}: ${e.code || 'errore'}`); }
}
const GLOB_ESCAPE = /[.+^${}()|[\]\\/]/g;
function globToken(pattern, i) {
  const c = pattern[i];
  if (c === '*' && pattern[i + 1] === '*') {
    const slash = pattern[i + 2] === '/';
    return { re: slash ? '(?:.*/)?' : '.*', skip: slash ? 2 : 1 };
  }
  if (c === '*') return { re: '[^/]*', skip: 0 };
  if (c === '?') return { re: '[^/]', skip: 0 };
  return { re: c.replace(GLOB_ESCAPE, '\\$&'), skip: 0 };
}
const MAX_BRACE_ALTERNATIVES = 64;
// Legge il gruppo { ... } che si apre in `open`: alternative al livello 0 e indice della graffa di chiusura.
function readBraceGroup(p, open) {
  const parts = [];
  let depth = 1, from = open + 1;
  for (let i = from; i < p.length; i += 1) {
    const c = p[i];
    if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    if (depth === 0) { parts.push(p.slice(from, i)); return { parts, end: i }; }
    if (c === ',' && depth === 1) { parts.push(p.slice(from, i)); from = i + 1; }
  }
  return toolErr('glob: graffa { non chiusa');
}
function capAlternatives(list) {
  if (list.length > MAX_BRACE_ALTERNATIVES) toolErr(`glob: oltre ${MAX_BRACE_ALTERNATIVES} alternative con le graffe`);
  return list;
}
function expandBraces(p) {
  const open = p.indexOf('{'), close = p.indexOf('}');
  if (close >= 0 && (open < 0 || close < open)) toolErr('glob: graffa } senza apertura');
  if (open < 0) return [p];
  const g = readBraceGroup(p, open);
  if (g.parts.length < 2) toolErr(g.parts[0] === '' ? 'glob: gruppo {} vuoto' : 'glob: gruppo {} senza virgola');
  const alts = capAlternatives(g.parts.flatMap(expandBraces));
  const tails = expandBraces(p.slice(g.end + 1));
  capAlternatives(new Array(alts.length * tails.length));
  return alts.flatMap((a) => tails.map((t) => p.slice(0, open) + a + t));
}
function singleGlobRegex(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const t = globToken(pattern, i);
    out += t.re;
    i += t.skip;
  }
  return out;
}
function globRegex(pattern) {
  if (typeof pattern !== 'string' || !pattern || pattern.length > MAX_PATTERN) toolErr('pattern glob non valido');
  return new RegExp('^(?:' + expandBraces(pattern).map(singleGlobRegex).join('|') + ')$');
}
function dirEntries(ctx, relDir) {
  const { abs } = relDir === '' ? { abs: ctx.root } : secure(ctx, relDir);
  const list = fsCall(() => fs.readdirSync(abs, { withFileTypes: true }), 'directory non leggibile');
  const visible = (e) => !isDeniedName(e.name) && (!e.isSymbolicLink() || trySecure(ctx, (relDir ? relDir + '/' : '') + e.name));
  return list.filter(visible).sort((a, b) => cmpStr(a.name, b.name));
}
function isRegularInside(ctx, rel) {
  const s = trySecure(ctx, rel);
  if (!s) return false;
  try { return fs.statSync(s.abs).isFile(); } catch { return false; }
}
function walkFiles(ctx, baseRel) {
  const out = []; let truncated = false;
  const visit = (rel) => {
    for (const e of dirEntries(ctx, rel)) {
      if (out.length >= MAX_WALK) { truncated = true; return; }
      const child = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) visit(child);
      else if ((e.isFile() || e.isSymbolicLink()) && isRegularInside(ctx, child)) out.push(child);
    }
  };
  visit(baseRel);
  return { files: out.sort(cmpStr), truncated };
}
// Registro delle enumerazioni (fase 10): la cache le ricalcola a ogni lettura; un'enumerazione troncata rende il risultato non cacheabile.
function recordEnum(ctx, e, truncated) {
  if (!ctx.enums) ctx.enums = [];
  ctx.enums.push(e);
  if (truncated) ctx.volatile = true;
}
function matchFiles(ctx, baseInput, pattern) {
  const base = baseInput === undefined ? { rel: '' } : secure(ctx, baseInput);
  const st = base.rel === '' ? null : fsCall(() => fs.statSync(secure(ctx, base.rel).abs), 'percorso assente');
  if (st && st.isFile()) {
    recordEnum(ctx, { op: 'glob', base: base.rel, pattern, files: [base.rel] }, false);
    return { files: [base.rel], truncated: false };
  }
  const re = globRegex(pattern), walk = walkFiles(ctx, base.rel), prefix = base.rel ? base.rel + '/' : '';
  if (walk.truncated) note(ctx, 'max_walk', 1);
  const files = walk.files.filter((f) => re.test(f.slice(prefix.length)));
  recordEnum(ctx, { op: 'glob', base: base.rel, pattern, files }, walk.truncated);
  return { files, truncated: walk.truncated };
}
// Ricalcola un'enumerazione registrata (glob/grep); true se il risultato e' identico.
function enumerateAgain(root, e) {
  const ctx = { root: fs.realpathSync(root) };
  const now = matchFiles(ctx, e.base === '' ? undefined : e.base, e.pattern).files;
  return now.length === e.files.length && now.every((f, i) => f === e.files[i]);
}
function capList(list, ctx) {
  if (list.length <= MAX_LIST) return { list, truncated: false };
  note(ctx, 'list_cap', list.length - MAX_LIST);
  return { list: list.slice(0, MAX_LIST), truncated: true };
}
const toolListDir = (ctx, a) => {
  const rel = secure(ctx, a.path).rel;
  ctx.volatile = true; // l'uscita include le dimensioni: non cacheabile
  const entries = dirEntries(ctx, rel).map((e) => {
    const type = e.isSymbolicLink() ? 'symlink' : e.isDirectory() ? 'dir' : 'file';
    const size = type === 'file' ? fs.lstatSync(path.join(ctx.root, rel, e.name)).size : 0;
    return { name: e.name, type, size };
  });
  const c = capList(entries, ctx);
  return { path: rel || '.', entries: c.list, truncated: c.truncated };
};
const toolGlob = (ctx, a) => {
  const m = matchFiles(ctx, a.path === undefined ? '.' : a.path, a.pattern);
  const c = capList(m.files, ctx);
  return { matches: c.list, truncated: c.truncated || m.truncated };
};
const toolStat = (ctx, a) => {
  ctx.volatile = true;
  const s = secure(ctx, a.path);
  if (!fs.existsSync(s.abs)) return { path: s.rel || '.', exists: false };
  const st = fs.statSync(s.abs), dir = st.isDirectory();
  return { path: s.rel || '.', type: dir ? 'dir' : 'file', size: dir ? 0 : st.size };
};
function readText(file, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(size, FILE_HARD));
    fs.readSync(fd, buf, 0, buf.length, 0);
    return normText(buf.toString('utf8'));
  } finally { fs.closeSync(fd); }
}
function lineRange(a, total) {
  const start = a.startLine === undefined ? 1 : a.startLine, end = a.endLine === undefined ? total : Math.min(a.endLine, total);
  if (!int(start, 1, 1e9) || (a.endLine !== undefined && !int(a.endLine, 1, 1e9))) toolErr('startLine/endLine non validi');
  return { start, end };
}
const toolReadFile = (ctx, a) => {
  const s = secure(ctx, a.path);
  const st = fsCall(() => fs.statSync(s.abs), 'file assente');
  if (!st.isFile()) toolErr('non e\' un file: ' + s.rel);
  const ranged = a.startLine !== undefined || a.endLine !== undefined;
  if (st.size > FILE_MAX && !ranged) toolErr('file oltre la dimensione massima: ' + s.rel);
  if (st.size > FILE_HARD) note(ctx, 'text_truncated', 1);
  const lines = splitLines(readText(s.abs, st.size)), { start, end } = lineRange(a, lines.length);
  return { path: s.rel, text: lines.slice(start - 1, Math.max(start - 1, end)).join('\n'), startLine: start, endLine: end, totalLines: lines.length, truncated: st.size > FILE_HARD };
};
function compileRegex(p) {
  if (typeof p !== 'string' || !p || p.length > MAX_PATTERN) toolErr('pattern regex non valido o oltre 200 caratteri');
  try { return new RegExp(p); } catch { return toolErr('regex non valida'); }
}
function grepFile(ctx, rel, re, per, out) {
  const s = secure(ctx, rel), st = fs.statSync(s.abs);
  if (st.size > FILE_MAX) return note(ctx, 'file_too_large', 1);
  const text = readText(s.abs, st.size);
  if (text.includes('\0')) return note(ctx, 'binary', 1);
  let n = 0;
  splitLines(text).forEach((line, i) => {
    if (!re.test(line)) return;
    if (n >= per) return note(ctx, 'max_per_file', 1);
    n += 1;
    if (line.length > 500) note(ctx, 'text_truncated', 1);
    out.push({ path: rel, line: i + 1, text: line.slice(0, 500) });
  });
}
const toolGrep = (ctx, a) => {
  const re = compileRegex(a.pattern);
  if (a.path === undefined && a.glob === undefined) toolErr('grep richiede path o glob');
  const per = a.maxPerFile === undefined ? Infinity : a.maxPerFile;
  if (per !== Infinity && !int(per, 1, 1e6)) toolErr('maxPerFile non valido');
  const m = matchFiles(ctx, a.path, a.glob === undefined ? '**' : a.glob), matches = [];
  for (const f of m.files) grepFile(ctx, f, re, per, matches);
  const c = capList(matches, ctx);
  return { matches: c.list, truncated: c.truncated || m.truncated };
};
function loadIcm(ctx) {
  const local = path.join(ctx.root, '.claude', 'routing', 'icm.cjs');
  return require(fs.existsSync(local) ? local : path.join(__dirname, '..', '..', '.claude', 'routing', 'icm.cjs'));
}
const toolIcmStatus = (ctx, a) => {
  const s = secure(ctx, a.run);
  const icm = loadIcm(ctx);
  const st = fsCall(() => icm.status(icm.loadRun(ctx.root, s.rel)), 'manifest ICM non leggibile');
  return { runId: st.runId, next: st.next, stages: st.stages.map((g) => ({ id: g.id, ok: g.ok, reason: g.reason === undefined ? null : g.reason })) };
};
const TOOLS = { listDir: toolListDir, glob: toolGlob, readFile: toolReadFile, grep: toolGrep, stat: toolStat, icmStatus: toolIcmStatus };

// ---------- operazioni ----------
function asList(v) {
  if (Array.isArray(v)) return v;
  if (isObj(v) && Array.isArray(v.matches)) return v.matches;
  if (isObj(v) && Array.isArray(v.entries)) return v.entries;
  return null;
}
const needList = (v, what) => asList(v) || toolErr(`${what}: serve una lista`);
const sameType = (a, b) => typeof a === typeof b && a !== null && b !== null;
const strOnly = (a, b) => typeof a === 'string' && typeof b === 'string';
const CMP_FN = {
  eq: (v, x) => sameType(v, x) && canonical(v) === canonical(x),
  ne: (v, x) => sameType(v, x) && canonical(v) !== canonical(x),
  gt: (v, x) => sameType(v, x) && typeof v !== 'object' && v > x,
  gte: (v, x) => sameType(v, x) && typeof v !== 'object' && v >= x,
  lt: (v, x) => sameType(v, x) && typeof v !== 'object' && v < x,
  lte: (v, x) => sameType(v, x) && typeof v !== 'object' && v <= x,
  in: (v, x) => x.some((y) => CMP_FN.eq(v, y)),
  contains: (v, x) => strOnly(v, x) && v.includes(x),
  startsWith: (v, x) => strOnly(v, x) && v.startsWith(x),
  endsWith: (v, x) => strOnly(v, x) && v.endsWith(x),
  exists: (v, x) => (v !== undefined) === x,
};
function evalWhere(item, p) {
  if (p.all) return p.all.every((q) => evalWhere(item, q));
  if (p.any) return p.any.some((q) => evalWhere(item, q));
  return CMP_FN[p.cmp](getPath(item, p.field), p.value);
}
const rank = (v) => (v === undefined || v === null ? 3 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
function compareValues(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return a - b;
  return ra === 1 ? cmpStr(a, b) : ra === 2 ? cmpStr(canonical(a), canonical(b)) : 0;
}
function compareBy(by) {
  return (x, y) => {
    for (const b of by) {
      const a1 = getPath(x, b.field), a2 = getPath(y, b.field), m1 = rank(a1) === 3, m2 = rank(a2) === 3;
      const c = m1 || m2 ? (m1 ? 1 : 0) - (m2 ? 1 : 0) : (b.order === 'desc' ? -1 : 1) * compareValues(a1, a2);
      if (c) return c;
    }
    return 0;
  };
}
const numField = (item, field) => {
  const v = getPath(item, field);
  return typeof v === 'number' ? v : toolErr(`aggregato su campo non numerico: ${field}`);
};
const AGG_FN = {
  count: (items) => items.length,
  sum: (items, f) => items.reduce((s, i) => s + numField(i, f), 0),
  min: (items, f) => Math.min(...items.map((i) => numField(i, f))),
  max: (items, f) => Math.max(...items.map((i) => numField(i, f))),
  first: (items, f) => getPath(items[0], f),
};
function opGroup(step, v) {
  const groups = new Map();
  for (const item of needList(v, 'group')) {
    const key = getPath(item, step.by) === undefined ? null : getPath(item, step.by), id = canonical(key);
    if (!groups.has(id)) groups.set(id, { key, items: [] });
    groups.get(id).items.push(item);
  }
  return [...groups.values()].sort((a, b) => compareValues(a.key, b.key)).map((g) => {
    const row = { key: g.key };
    for (const [name, a] of Object.entries(step.aggregates || {})) setKey(row, name, AGG_FN[a.fn](g.items, a.field));
    return row;
  });
}
function pickFields(o, fields) {
  const out = {};
  if (!isObj(o)) return toolErr('pick: serve un oggetto');
  for (const f of fields) if (has(o, f)) setKey(out, f, o[f]);
  return out;
}
function opUnique(step, v) {
  const seen = new Set();
  return needList(v, 'unique').filter((x) => {
    const id = canonical(step.field === undefined ? x : getPath(x, step.field));
    return seen.has(id) ? false : (seen.add(id), true);
  });
}
function opCount(v) {
  if (typeof v === 'string') return splitLines(v).length;
  const list = asList(v);
  return list ? list.length : isObj(v) ? Object.keys(v).length : toolErr('count: tipo non supportato');
}
// Taglio a MAX_LIST con registro delle voci perse.
function capNote(list, cv) {
  if (cv && list.length > MAX_LIST) cov.add(cv, 'list_cap', list.length - MAX_LIST);
  return list.slice(0, MAX_LIST);
}
function opLines(step, v, cv) {
  if (typeof v !== 'string') toolErr('lines: serve una stringa');
  const all = splitLines(normText(v)), start = step.start || 1, end = Math.min(step.end || all.length, all.length);
  return capNote(all.slice(start - 1, end), cv).map((text, i) => ({ n: start + i, text }));
}
function opFlatten(step, v, cv) {
  const all = needList(v, 'flatten').reduce((acc, x) => acc.concat(Array.isArray(x) ? x : toolErr('flatten: servono liste di liste')), []);
  return capNote(all, cv);
}
const OP_FN = {
  filter: (s, v) => needList(v, 'filter').filter((i) => evalWhere(i, s.where)),
  pick: (s, v) => (Array.isArray(v) ? v.map((o) => pickFields(o, s.fields)) : pickFields(v, s.fields)),
  sort: (s, v) => [...needList(v, 'sort')].sort(compareBy(s.by)),
  unique: opUnique,
  group: opGroup,
  count: (s, v) => opCount(v),
  take: (s, v) => needList(v, 'take').slice(0, s.n),
  flatten: opFlatten,
  lines: opLines,
};
const AGGREGATING = new Set(['group', 'sort', 'count', 'unique']);
const applyOp = (step, value, cv) => OP_FN[step.op](step, value, cv);

// ---------- esecuzione ----------
function resolveRefs(value, env) {
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, env));
  if (!isObj(value)) return value;
  if (has(value, 'ref')) {
    const v = getPath(env, value.ref);
    return v === undefined ? toolErr(`riferimento senza valore: ${value.ref}`) : v;
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) setKey(out, k, resolveRefs(v, env));
  return out;
}
function checkClock(st, stepId) {
  if (st.now() > st.deadlineAt) fail('E_DEADLINE', `superato deadlineMs (${st.limits.deadlineMs})`, stepId);
}
function callTool(st, step, args, stepCov) {
  if (st.count >= st.limits.maxCalls) fail('E_LIMIT_CALLS', `superato maxCalls (${st.limits.maxCalls})`, step.id);
  checkClock(st, step.id);
  st.count += 1;
  if (st.onCall) st.onCall(st.count);
  st.ctx.cov = cov.empty();
  const result = TOOLS[step.tool](st.ctx, args), text = canonical(result);
  cov.absorb(stepCov, st.ctx.cov);
  st.ctx.cov = null;
  st.calls.push({ step: step.id, tool: step.tool, argsHash: sha(canonical(args)), resultHash: sha(text), bytes: Buffer.byteLength(text) });
  return result;
}
const covOf = (st, ref) => st.cov[String(ref).split('.')[0]];
function runToolStep(st, env, step, c) {
  if (step.each === undefined) return callTool(st, step, resolveRefs(step.args, env), c);
  const list = needList(env[step.each], 'each');
  cov.absorb(c, covOf(st, step.each));
  return list.map((el) => callTool(st, step, resolveRefs(step.args, { ...env, [step.as]: el }), c));
}
function renderOutput(value, limits, truncate, remedy) {
  const text = canonical(value) + '\n', bytes = Buffer.byteLength(text);
  if (bytes <= limits.maxOutputBytes) return text;
  if (!truncate) fail('E_OUTPUT_TOO_LARGE', `output di ${bytes} byte oltre maxOutputBytes ${limits.maxOutputBytes}${remedy ? '. Rimedio: ' + remedy : ''}`);
  const buf = Buffer.from(text);
  for (let n = limits.maxOutputBytes - 64; ; n = Math.floor(n * 0.9)) {
    let cut = Math.max(0, n);
    while (cut > 0 && cut < buf.length && (buf[cut] & 0xc0) === 0x80) cut -= 1;
    const out = canonical({ truncated: true, bytes, head: buf.subarray(0, cut).toString('utf8') }) + '\n';
    if (Buffer.byteLength(out) <= limits.maxOutputBytes || cut === 0) return out;
  }
}
function opConcat(step, env, cv) {
  const out = [];
  for (const ref of step.from) {
    const v = getPath(env, ref);
    if (v === undefined) toolErr(`concat: riferimento senza valore: ${ref}`);
    if (Array.isArray(v)) out.push(...v); else out.push(v);
  }
  return capNote(out, cv);
}
// Un aggregato su dati incompleti non e' mai un risultato esatto: errore dedicato, senza contenuti.
function requireComplete(step, c) {
  try { cov.assertComplete(c, step.op); } catch (e) { fail('E_INCOMPLETE', e.message, step.id); }
}
function computeOp(st, env, step, c) {
  cov.absorb(c, covOf(st, step.from));
  if (AGGREGATING.has(step.op)) requireComplete(step, c);
  return applyOp(step, getPath(env, step.from), c);
}
function computeStep(st, env, step, c) {
  if (step.values) return step.values;
  if (step.tool) return runToolStep(st, env, step, c);
  if (step.op === 'concat') {
    for (const ref of step.from) cov.absorb(c, covOf(st, ref));
    return opConcat(step, env, c);
  }
  return computeOp(st, env, step, c);
}
function runStep(st, env, step) {
  try {
    const c = cov.empty();
    env[step.id] = computeStep(st, env, step, c);
    st.cov[step.id] = c;
  } catch (e) { if (e instanceof PtcError && e.step === null) e.step = step.id; throw e; }
}
function runSteps(st, plan, env) {
  for (const step of plan.steps) {
    checkClock(st, step.id);
    runStep(st, env, step);
  }
}
function newState(limits, opts) {
  const now = opts.now || Date.now;
  return { ctx: { root: fs.realpathSync(opts.root) }, limits, now, deadlineAt: now() + limits.deadlineMs, count: 0, calls: [], onCall: opts.onCall, cov: {} };
}
// In anteprima un risultato incompleto e' marcato, non presentato come esatto.
function previewValue(st, plan, preview) {
  const value = st.env[plan.output], c = st.cov[plan.output];
  if (!preview || cov.isComplete(c)) return value;
  return { preview: true, incomplete: true, causes: cov.causesOf(c), data: value };
}
// Senza preview, un output finale incompleto resta invariato su stdout ma l'avviso va su stderr (solo tipi e conteggi).
function warningOf(st, plan, preview) {
  const c = st.cov[plan.output];
  return !preview && !cov.isComplete(c) ? `AVVISO: output incompleto (${cov.describe(c)})\n` : null;
}
function executePlan(rawPlan, opts) {
  const { plan, limits, truncate, preview } = validatePlan(rawPlan, Object.keys(opts.seed || {}));
  const st = newState(limits, opts);
  const env = { ...(opts.seed || {}) };
  st.env = env;
  try {
    runSteps(st, plan, env);
    const text = renderOutput(previewValue(st, plan, preview), limits, truncate);
    return { text, value: JSON.parse(text), outputHash: sha(text), calls: st.calls, count: st.count, warning: warningOf(st, plan, preview), cov: st.cov[plan.output] };
  } catch (e) {
    const err = e instanceof PtcError ? e : new PtcError('E_INTERNAL', String(e && e.message));
    err.calls = st.calls; err.count = st.count;
    throw err;
  }
}

// ---------- git-dir e log ----------
function readTrim(file) { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return null; } }
function resolveGitDir(root) {
  const dot = path.join(root, '.git');
  let st;
  try { st = fs.statSync(dot); } catch { return null; }
  let gitDir = dot;
  if (st.isFile()) {
    const m = /^gitdir:\s*(.+)$/m.exec(readTrim(dot) || '');
    if (!m) return null;
    gitDir = path.resolve(root, m[1].trim());
  }
  return { gitDir, head: readHead(gitDir) };
}
function readRef(gitDir, name) {
  const common = readTrim(path.join(gitDir, 'commondir')), base = common ? path.resolve(gitDir, common) : gitDir;
  const direct = readTrim(path.join(gitDir, name)) || readTrim(path.join(base, name));
  if (direct) return direct;
  const packed = (readTrim(path.join(base, 'packed-refs')) || '').split('\n').find((l) => l.endsWith(' ' + name));
  return packed ? packed.split(' ')[0] : null;
}
function readHead(gitDir) {
  const head = readTrim(path.join(gitDir, 'HEAD'));
  if (!head) return null;
  const ref = /^ref:\s*(.+)$/.exec(head);
  return ref ? readRef(gitDir, ref[1]) : head;
}
function appendLog(logDir, file, record) {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, file), JSON.stringify(record) + '\n');
  } catch { /* il log non deve far fallire il piano */ }
}
function logTarget(opts) {
  if (opts.logDir) return { logDir: opts.logDir, head: (resolveGitDir(opts.root) || {}).head || null };
  const git = resolveGitDir(opts.root);
  return git ? { logDir: path.join(git.gitDir, 'claude-routing-work', 'ptc-local'), head: git.head } : null;
}
function writeLogs(opts, rec) {
  const t = logTarget(opts);
  if (!t) return;
  appendLog(t.logDir, 'runs.jsonl', { v: 1, planHash: rec.planHash, head: t.head, calls: rec.calls, outputHash: rec.outputHash, outputBytes: rec.outputBytes, status: rec.status, durationMs: rec.durationMs });
  appendLog(t.logDir, 'calls.jsonl', { at: Date.now(), calls: rec.count, planHash: rec.planHash });
}

// ---------- runner ----------
const errorOut = (e) => ({ code: e.code, message: e.message, step: e.step === undefined ? null : e.step });
function parsePlanText(text) {
  if (Buffer.byteLength(text) > MAX_PLAN) fail('E_SCHEMA', 'piano oltre 65536 byte');
  try { return JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return fail('E_SCHEMA', 'JSON del piano non valido'); }
}
function executeInWorker(plan, opts, deadlineMs, recipe) {
  return new Promise((resolve) => {
    const counter = new Int32Array(new SharedArrayBuffer(4));
    const w = new Worker(__filename, { workerData: { ptcLocal: true, plan, recipe: recipe || null, root: opts.root, counter } });
    let done = false, timer = null;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); w.terminate(); resolve(r); };
    timer = setTimeout(() => finish({ ok: false, error: { code: 'E_DEADLINE', message: `superato deadlineMs (${deadlineMs})`, step: null }, calls: [], count: Atomics.load(counter, 0) }), deadlineMs + 250);
    w.on('message', finish);
    w.on('error', (e) => finish({ ok: false, error: { code: 'E_INTERNAL', message: String(e.message), step: null }, calls: [], count: Atomics.load(counter, 0) }));
    w.on('exit', () => finish({ ok: false, error: { code: 'E_INTERNAL', message: 'worker terminato', step: null }, calls: [], count: Atomics.load(counter, 0) }));
  });
}
// Tabella id -> implementazione ottimizzata (caricata alla prima esecuzione per evitare dipendenze circolari).
function recipeImpl(id) {
  const t = require('./text-recipes.cjs');
  const impls = { grep_rank: require('./grep-reduce.cjs').grepRank, file_stats: t.fileStats, grep_count: t.grepCount, multi_grep: t.multiGrep, file_headers: t.fileHeaders, file_sections: t.fileSections, log_summary: t.logSummary };
  return impls[id] || structuredImpl(id);
}
// Ricette strutturate (fase 06), caricate solo se richieste.
function structuredImpl(id) {
  const s = require('./structured-recipes.cjs');
  const impls = { json_extract: s.jsonExtract, config_compare: s.configCompare, icm_summary: s.icmSummary, duplicate_detection: s.duplicateDetection, project_inventory: s.projectInventory, symbol_refs: s.symbolRefs, dependency_scan: s.dependencyScan };
  return impls[id];
}
// Byte grezzi di un file di dimensione nota (tetto FILE_HARD).
function readBytes(file, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(size, FILE_HARD));
    fs.readSync(fd, buf, 0, buf.length, 0);
    return buf;
  } finally { fs.closeSync(fd); }
}
// icm.cjs del kit (accanto a questo codice): mai quello della radice analizzata.
const kitIcm = () => require(path.join(__dirname, '..', '..', '.claude', 'routing', 'icm.cjs'));
// Ricetta (P1.1, P1.2): percorso ottimizzato, output {data, meta} esatto oppure E_INCOMPLETE. Il piano v1 espanso resta il riferimento.
const RECIPE_MAX_OUTPUT = 32768;
const RECIPE_REMEDY = 'restringi glob, riduci lines, oppure usa multi_grep con output text';
function executeRecipe(plan, recipe, opts) {
  const limits = { ...validatePlan(plan).limits, maxOutputBytes: RECIPE_MAX_OUTPUT }, st = newState(limits, opts);
  const seen = new Set();
  const track = (fn) => (file, size) => { seen.add(file); return fn(file, size); };
  const volatileIcm = () => { st.ctx.volatile = true; return kitIcm(); };
  const h = { FILE_MAX, note, readText: track(readText), splitLines, compileRegex, matchFiles, trySecure, checkClock, cmpStr, readBytes: track(readBytes), kitIcm: volatileIcm };
  if (opts.onCall) opts.onCall(1);
  checkClock(st, null);
  const r = recipeImpl(recipe.id)(h, st, recipe.args);
  if (r.incomplete) fail('E_INCOMPLETE', `${recipe.id}: dati incompleti (${r.incomplete})`);
  const text = renderOutput({ data: r.data, meta: r.meta }, limits, false, RECIPE_REMEDY);
  const call = { step: recipe.id, tool: recipe.id, argsHash: sha(canonical(recipe.args)), resultHash: sha(text), bytes: Buffer.byteLength(text) };
  return { text, value: JSON.parse(text), outputHash: sha(text), calls: [call], count: 1, warning: null, cov: r.cov, inputs: inputPaths(opts.root, seen), enums: st.ctx.enums || [], volatile: st.ctx.volatile === true || seen.size > INPUTS_MAX };
}
// Percorsi letti dalla ricetta, relativi alla radice, ordinati e limitati (per la firma degli handle).
const INPUTS_MAX = 10000;
function inputPaths(root, seen) {
  let base = root;
  try { base = fs.realpathSync(root); } catch { /* radice come data */ }
  const rel = [...seen].map((f) => (path.isAbsolute(f) ? path.relative(base, f).split(path.sep).join('/') : f));
  return [...new Set(rel)].sort(cmpStr).slice(0, INPUTS_MAX);
}
// Impronta sha256 dei file indicati (percorsi relativi alla radice); un file illeggibile non compare.
function fingerprintOf(root, paths) {
  const out = {};
  for (const p of paths) {
    try { out[p] = crypto.createHash('sha256').update(fs.readFileSync(path.resolve(root, p))).digest('hex'); } catch { /* assente: l'handle risultera' non valido */ }
  }
  return out;
}
const runCore = (plan, opts) => (opts.recipe ? executeRecipe(plan, opts.recipe, opts) : executePlan(plan, { root: opts.root, now: opts.now, onCall: opts.onCall }));
function executeInline(plan, opts) {
  try { return { ok: true, ...runCore(plan, opts) }; } catch (e) {
    const err = e instanceof PtcError ? e : new PtcError('E_INTERNAL', String(e && e.message));
    return { ok: false, error: errorOut(err), calls: err.calls || [], count: err.count || 0 };
  }
}
const finalResult = (error) => ({ stdout: canonical({ error }) + '\n', exitCode: EXIT[error.code] || 1, outputHash: null });
// Una richiesta con chiave "recipe" e' compilata nel piano v1 equivalente, validato prima di qualsiasi I/O.
function checkRequest(raw) {
  if (!isObj(raw) || !has(raw, 'recipe')) return { plan: raw, checked: validatePlan(raw) };
  const c = require('./compile-recipe.cjs').compileRecipe(raw);
  if (!c.ok) return fail('E_SCHEMA', c.message);
  return { plan: c.plan, recipe: { id: c.id, revision: c.revision, args: c.args }, store: c.store === true, checked: validatePlan(c.plan) };
}
// store:true: solo con handle di sessione attivi e risultato completo; altrimenti nessun handle.
function storeResult(opts, c, r, res) {
  const put = opts.handles.put(r.text, fingerprintOf(opts.root, r.inputs || []));
  if (!put.ok) return finalResult({ code: put.code, message: put.reason, step: null });
  return { stdout: canonical({ handle: put.id, bytes: put.bytes, outputHash: res.outputHash, ttlMs: put.ttlMs }) + '\n', exitCode: 0, outputHash: res.outputHash };
}
function applyStore(opts, c, r, built) {
  if (!c.store || built.status !== 'ok') return built.res;
  if (!cov.isComplete(r.cov)) return finalResult({ code: 'E_INCOMPLETE', message: 'store rifiutato: risultato incompleto', step: null });
  return storeResult(opts, c, r, built.res);
}
function storeUnavailable(opts, c) {
  if (!c.store || opts.handles) return null;
  return { code: 'E_SCHEMA', message: 'store:true richiede una sessione persistente (server MCP con handle attivi)', step: null };
}
function finishWithStore(opts, c, r, built) {
  const res = applyStore(opts, c, r, built);
  return { res, status: res === built.res || res.exitCode === 0 ? built.status : 'E_INCOMPLETE' };
}
function checkPlanText(planText) {
  try { return checkRequest(parsePlanText(planText)); } catch (e) { return { error: errorOut(e instanceof PtcError ? e : new PtcError('E_INTERNAL', String(e.message))) }; }
}
function buildResult(r, expect) {
  if (!r.ok) return { status: r.error.code, res: finalResult(r.error) };
  if (expect && expect !== r.outputHash) return { status: 'E_EXPECT', res: finalResult({ code: 'E_EXPECT', message: `hash atteso ${expect}, ottenuto ${r.outputHash}`, step: null }) };
  const res = { stdout: r.text, exitCode: 0, outputHash: r.outputHash };
  if (r.warning) res.stderr = r.warning;
  return { status: 'ok', res };
}

// ---------- telemetria per tentativo (P0.5) ----------
// File separato attempts.jsonl: runs.jsonl e calls.jsonl restano un record per esecuzione. Nessun dato sensibile:
// solo conteggi, byte, hash e codici. Interruttore CARONTE_PTC_TELEMETRY=off|0|false.
const PTC_REVISION = 3;
const ATTEMPTS_MAX_BYTES = 1024 * 1024;
// Unica lettura dell'ambiente del modulo, solo per l'interruttore: il test "sorgente" ammette soltanto questa chiave.
const telemetryOff = () => ['off', '0', 'false'].includes(String(process.env.CARONTE_PTC_TELEMETRY || '').trim().toLowerCase());
function rotateFile(file, rotated) {
  let size = 0;
  try { size = fs.statSync(file).size; } catch { return; }
  if (size > ATTEMPTS_MAX_BYTES) fs.renameSync(file, rotated);
}
const rotateAttempts = (logDir) => rotateFile(path.join(logDir, 'attempts.jsonl'), path.join(logDir, 'attempts.1.jsonl'));
// Router in sola osservazione (P2.2): mai effetti su esecuzione o output; configurazione solo iniettata (opts.router, opts.routerConfig).
function observeRoute(opts, attempt) {
  try {
    const observe = typeof opts.router === 'function' ? opts.router : require('./router.cjs').observe;
    return observe(attempt, opts.routerConfig);
  } catch { return { error: 'router_failed' }; }
}
function recordAttempt(opts, ev) {
  if (telemetryOff()) return;
  try {
    const t = logTarget(opts);
    if (!t) return;
    fs.mkdirSync(t.logDir, { recursive: true });
    rotateAttempts(t.logDir);
    const full = { v: 1, at: Date.now(), attempt: crypto.randomBytes(8).toString('hex'), source: opts.source === 'mcp' ? 'mcp' : 'cli', mode: 'run', recipeId: 'plan', revision: PTC_REVISION, ...ev };
    full.route = observeRoute(opts, full);
    fs.appendFileSync(path.join(t.logDir, 'attempts.jsonl'), JSON.stringify(full) + '\n');
    recordSignature(opts, t.logDir, full.attempt, ev._sig);
  } catch { /* la telemetria non deve far fallire il piano */ }
}
// ---------- apprendimento (fase 11): firma strutturale in un file laterale, join per attempt in lettura ----------
const PROCESS_SESSION = crypto.randomBytes(8).toString('hex');
const sessionOf = (opts) => (opts.source === 'mcp' ? PROCESS_SESSION : (opts.session || null));
function recordSignature(opts, logDir, attempt, src) {
  if (!src || !src.plan) return;
  const learn = require('./learn.cjs');
  const signature = learn.signatureOf(src.plan, src.recipe ? src.recipe.id : null);
  const file = path.join(logDir, 'signatures.jsonl');
  rotateFile(file, path.join(logDir, 'signatures.1.jsonl'));
  fs.appendFileSync(file, JSON.stringify({ v: 1, attempt, session: sessionOf(opts), signatureHash: learn.signatureHash(signature), signature }) + '\n');
}
function readJsonl(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const out = [];
  for (const line of text.split('\n')) {
    try { const v = JSON.parse(line); if (v && typeof v === 'object') out.push(v); } catch { /* riga malformata ignorata */ }
  }
  return out;
}
// Guscio con I/O: unisce attempts.jsonl e signatures.jsonl per attempt e delega a learn.candidates.
function learnCandidates(opts) {
  const t = logTarget(opts || {});
  if (!t) return [];
  const sigs = new Map(readJsonl(path.join(t.logDir, 'signatures.jsonl')).map((s) => [s.attempt, s]));
  const joined = readJsonl(path.join(t.logDir, 'attempts.jsonl')).filter((a) => sigs.has(a.attempt)).map((a) => {
    const s = sigs.get(a.attempt);
    return { attempt: a.attempt, at: a.at, status: a.status, complete: a.complete, session: s.session === undefined ? null : s.session, signatureHash: s.signatureHash, signature: s.signature };
  });
  return require('./learn.cjs').candidates(joined, opts);
}
function attemptOf(planText, started, base) {
  return { planHash: null, calls: 0, inputBytes: Buffer.byteLength(planText), outputBytes: 0, complete: null, causes: {}, durationMs: Date.now() - started, ...base };
}
function runResultAttempt(planText, started, c, r, status, res) {
  const cv = r.ok ? r.cov : null;
  const ev = attemptOf(planText, started, {
    ...(c.recipe ? { recipeId: c.recipe.id, revision: c.recipe.revision } : {}),
    planHash: sha(canonical(c.plan)), calls: r.count, outputBytes: Buffer.byteLength(res.stdout || ''), status,
    complete: r.ok ? cov.isComplete(cv) : null, causes: cv ? cov.causesOf(cv) : {},
  });
  Object.defineProperty(ev, '_sig', { value: { plan: c.plan, recipe: c.recipe || null }, enumerable: false });
  return ev;
}
// ---------- cache dei risultati (fase 10) ----------
// Impronta forte per la cache: contenuto e percorso risolto (un link ripuntato invalida). Un file illeggibile non compare.
function fingerprintStrongOf(root, paths) {
  const out = {};
  let base = root;
  try { base = fs.realpathSync(root); } catch { /* radice come data */ }
  for (const p of paths) {
    try {
      const real = fs.realpathSync(path.resolve(root, p));
      out[p] = crypto.createHash('sha256').update(path.relative(base, real).split(path.sep).join('/') + '\0').update(fs.readFileSync(real)).digest('hex');
    } catch { /* assente: la voce risultera' non valida */ }
  }
  return out;
}
const hrMs = () => Number(process.hrtime.bigint()) / 1e6;
function cacheKeyOf(opts, c) {
  const d = opts.cacheDomain || {};
  let project = opts.root;
  try { project = fs.realpathSync(opts.root); } catch { /* radice come data */ }
  return require('./cache.cjs').keyOf({ project, worktree: d.worktree === undefined ? null : d.worktree, perms: d.perms === undefined ? null : d.perms, runnerRevision: PTC_REVISION, recipeId: c.recipe ? c.recipe.id : null, recipeRevision: c.recipe ? c.recipe.revision : null, recipeArgs: c.recipe ? c.recipe.args : null, planHash: sha(canonical(c.plan)) });
}
// Validazione a ogni lettura: impronte dei file e ricalcolo delle enumerazioni; ogni dubbio vale come non valido.
function cacheCheck(opts, entry) {
  if (entry.runnerRevision !== PTC_REVISION) return false;
  const t0 = hrMs();
  const changed = require('./handles.cjs').inputsChanged(entry.inputs, (ps) => fingerprintStrongOf(opts.root, ps));
  const t1 = hrMs();
  const same = !changed && entry.enums.every((e) => { try { return enumerateAgain(opts.root, e); } catch { return false; } });
  return { ok: same, verifyMs: t1 - t0, scanMs: hrMs() - t1 };
}
const cacheable = (c, r) => r.ok && c.recipe && cov.isComplete(r.cov) && !r.volatile && Array.isArray(r.inputs) && Array.isArray(r.enums);
function cacheStore(opts, c, r) {
  try {
    if (!cacheable(c, r)) return;
    const inputs = fingerprintStrongOf(opts.root, r.inputs);
    if (Object.keys(inputs).length !== r.inputs.length) return;
    opts.cache.put(cacheKeyOf(opts, c), { value: r, inputs, enums: r.enums, runnerRevision: PTC_REVISION, bytes: Buffer.byteLength(r.text) });
  } catch { /* in dubbio non si memorizza: la cache resta invariata */ }
}
function cacheLookup(opts, c) {
  if (!opts.cache || c.store) return null;
  try {
    const hit = opts.cache.get(cacheKeyOf(opts, c), (entry) => cacheCheck(opts, entry));
    return hit ? structuredClone(hit.value) : null;
  } catch { return null; }
}
async function executeFresh(c, opts) {
  const r = opts.useWorker ? await executeInWorker(c.plan, opts, c.checked.limits.deadlineMs, c.recipe) : executeInline(c.plan, { ...opts, recipe: c.recipe });
  if (opts.cache && !c.store) cacheStore(opts, c, r);
  return r;
}
async function runPlan(planText, opts) {
  const started = Date.now();
  const c = checkPlanText(planText);
  if (c.error) {
    recordAttempt(opts, attemptOf(planText, started, { status: c.error.code }));
    return finalResult(c.error);
  }
  if (opts.validateOnly) return { stdout: '{"valid":true}\n', exitCode: 0, outputHash: null };
  const noStore = storeUnavailable(opts, c);
  if (noStore) {
    recordAttempt(opts, attemptOf(planText, started, { status: noStore.code }));
    return finalResult(noStore);
  }
  const r = cacheLookup(opts, c) || await executeFresh(c, opts);
  const built = buildResult(r, opts.expect);
  const { res, status } = finishWithStore(opts, c, r, built);
  writeLogs(opts, { planHash: sha(canonical(c.plan)), calls: r.calls, count: r.count, outputHash: r.ok ? r.outputHash : null, outputBytes: r.ok ? Buffer.byteLength(r.text) : 0, status, durationMs: Date.now() - started });
  recordAttempt(opts, runResultAttempt(planText, started, c, r, status, res));
  return res;
}

// ---------- CLI ----------
function parseArgs(argv) {
  const o = { validateOnly: false, expect: null, source: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--validate') o.validateOnly = true;
    else if (argv[i] === '--expect') { i += 1; o.expect = argv[i] || null; }
    else o.source = argv[i];
  }
  return o;
}
const usageOut = () => canonical({ error: { code: 'E_SCHEMA', message: 'uso: ptc-local [--validate] [--expect <hash>] <piano.json|->', step: null } }) + '\n';
const readSource = (source) => { try { return fs.readFileSync(source === '-' ? 0 : source, 'utf8'); } catch { return ''; } };
async function main(argv) {
  const a = parseArgs(argv);
  if (!a.source || (argv.includes('--expect') && !a.expect)) {
    process.stdout.write(usageOut());
    process.exitCode = 2;
    return;
  }
  const r = await runPlan(readSource(a.source), { root: process.cwd(), validateOnly: a.validateOnly, expect: a.expect, useWorker: true, source: 'cli' });
  process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  process.exitCode = r.exitCode;
}
function workerMain() {
  const { plan, recipe, root, counter } = workerData;
  const onCall = (n) => Atomics.store(counter, 0, n);
  const r = executeInline(plan, { root, onCall, recipe });
  parentPort.postMessage(r);
}

if (!isMainThread && workerData && workerData.ptcLocal) workerMain();
else if (require.main === module) main(process.argv.slice(2));

module.exports = { learnCandidates, fingerprintStrongOf, enumerateAgain, PTC_REVISION, fingerprintOf, EXIT, validatePlan, executePlan, runPlan, applyOp, canonical, hashOf, resolveGitDir, PtcError, TOOLS, MAX_BRACE_ALTERNATIVES };
