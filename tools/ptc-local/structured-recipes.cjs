'use strict';
// Ricette strutturate (PTC v3, fase 06): json_extract, config_compare, icm_summary, project_inventory, duplicate_detection.
// Ogni ricetta restituisce {data, meta} esatti oppure E_INCOMPLETE (via withCoverage). h e' l'insieme di helper iniettato.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { forEachFile, readChecked, withCoverage } = require('./grep-reduce.cjs');
const { baseMeta, perFile, MAX_WORK } = require('./text-recipes.cjs');
const jsDeps = require('./js-deps.cjs');

const MAX_LIST = 1000;
const MAX_DEPTH = 64;

// ---------- pointer RFC 6901 ----------
const POINTER_RE = /^(?:\/(?:[^~/]|~[01])*)*$/;
const INDEX_RE = /^(0|[1-9][0-9]*)$/;
const isPointer = (p) => typeof p === 'string' && p.length <= 200 && POINTER_RE.test(p);
const parsePointer = (p) => (p === '' ? [] : p.slice(1).split('/').map((t) => t.replace(/~1/g, '/').replace(/~0/g, '~')));
const escapeToken = (t) => t.replace(/~/g, '~0').replace(/\//g, '~1');
const stripBom = (t) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);
const isContainer = (v) => v !== null && typeof v === 'object';

// Un passo di risoluzione: {found, value}.
function stepInto(node, tok) {
  if (Array.isArray(node)) return INDEX_RE.test(tok) && Number(tok) < node.length ? { found: true, value: node[Number(tok)] } : { found: false };
  if (isContainer(node) && Object.hasOwn(node, tok)) return { found: true, value: node[tok] };
  return { found: false };
}

function resolvePointer(doc, tokens) {
  let cur = { found: true, value: doc };
  for (const tok of tokens) {
    cur = stepInto(cur.value, tok);
    if (!cur.found) return cur;
  }
  return cur;
}

// Spinge la riga in lista con tetto MAX_LIST, registrando l'eccesso come list_cap.
function capList(h, st, rows) {
  if (rows.length > MAX_LIST) h.note(st.ctx, 'list_cap', rows.length - MAX_LIST);
  return rows.slice(0, MAX_LIST);
}

// ---------- json_extract ----------
function extractOne(rd, tokens) {
  let doc;
  try { doc = JSON.parse(stripBom(rd.text)); } catch (e) { return { status: 'invalid_json' }; }
  const hit = resolvePointer(doc, tokens);
  return hit.found ? { status: 'found', value: hit.value } : { status: 'missing' };
}

const countStatus = (rows, status) => rows.filter((x) => x[1].status === status).length;

function jsonExtract(h, st, args) {
  return withCoverage(st, () => {
    const tokens = parsePointer(args.pointer);
    const { rows, r } = perFile(h, st, args.glob, (rd) => extractOne(rd, tokens));
    const meta = baseMeta('files', r, { found: countStatus(rows, 'found'), missing: countStatus(rows, 'missing'), invalid: countStatus(rows, 'invalid_json') });
    return { data: capList(h, st, rows), meta };
  });
}

// ---------- config_compare ----------
const kindOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

function pushDiff(c, item) {
  c.items.push(item);
}

function childKeys(l, r, kind) {
  if (kind === 'array') return Array.from({ length: Math.max(l.length, r.length) }, (_, i) => String(i));
  return [...new Set([...Object.keys(l), ...Object.keys(r)])];
}

const hasKey = (node, key, kind) => (kind === 'array' ? Number(key) < node.length : Object.hasOwn(node, key));

function diffChildren(c, l, r, ptr, depth, kind) {
  for (const key of childKeys(l, r, kind)) {
    const p = `${ptr}/${escapeToken(key)}`, hl = hasKey(l, key, kind), hr = hasKey(r, key, kind);
    if (hl && hr) diffNode(c, l[key], r[key], p, depth + 1);
    else if (hl) pushDiff(c, [p, 'removed', l[key]]);
    else pushDiff(c, [p, 'added', r[key]]);
  }
}

function diffNode(c, l, r, ptr, depth) {
  if (depth > MAX_DEPTH) { c.deep = true; return; }
  const kind = kindOf(l);
  if (kind !== kindOf(r)) pushDiff(c, [ptr, 'changed', l, r]);
  else if (kind === 'array' || kind === 'object') diffChildren(c, l, r, ptr, depth, kind);
  else if (l !== r) pushDiff(c, [ptr, 'changed', l, r]);
}

// Documento JSON del file indicato: {ok, value} oppure {ok:false}.
function loadDoc(h, st, rel) {
  const s = h.trySecure(st.ctx, rel);
  if (!s) return { ok: false };
  try {
    const rd = readChecked(h, st.ctx, s);
    return rd ? { ok: true, value: JSON.parse(stripBom(rd.text)) } : { ok: false };
  } catch (e) { return { ok: false }; }
}

function compareAt(c, left, right, base) {
  const tokens = parsePointer(base), a = resolvePointer(left, tokens), b = resolvePointer(right, tokens);
  if (a.found && b.found) diffNode(c, a.value, b.value, base, 0);
  else if (a.found) pushDiff(c, [base, 'removed', a.value]);
  else if (b.found) pushDiff(c, [base, 'added', b.value]);
}

function configCompare(h, st, args) {
  return withCoverage(st, () => {
    const docs = [loadDoc(h, st, args.left), loadDoc(h, st, args.right)];
    const invalid = [args.left, args.right].filter((_, i) => !docs[i].ok);
    const c = { items: [], deep: false };
    if (invalid.length === 0) compareAt(c, docs[0].value, docs[1].value, args.pointer);
    if (c.deep) h.note(st.ctx, 'work_cap', 1);
    c.items.sort((a, b) => h.cmpStr(a[0], b[0]));
    const data = capList(h, st, c.items);
    const equal = invalid.length > 0 ? null : data.length === 0;
    return { data, meta: { unit: 'differences', complete: true, filesScanned: 2, excluded: 0, truncated: false, equal, diffs: data.length, invalid } };
  });
}

// ---------- icm_summary ----------
const emptyIcm = (state) => ({ state, runId: null, next: null, stages: [] });

function readIcm(h, st, s) {
  const icm = h.kitIcm();
  let status;
  try { status = icm.status(icm.loadRun(st.ctx.root, s.rel)); } catch (e) { return emptyIcm('invalid'); }
  const stages = status.stages.map((g) => [g.id, g.ok, g.reason === undefined ? null : g.reason]);
  const open = status.stages.find((g) => !g.ok);
  return { state: open ? 'incomplete' : 'complete', runId: status.runId, next: open ? open.id : null, stages };
}

// run: percorso a run.json, cartella (con o senza slash finale) oppure id del run.
function runPathOf(run) {
  if (run.endsWith('.json')) return run;
  if (run.includes('/')) return run.replace(/\/+$/, '') + '/run.json';
  return `.icm/${run}/run.json`;
}

function icmSummary(h, st, args) {
  return withCoverage(st, () => {
    const s = h.trySecure(st.ctx, runPathOf(args.run));
    const present = Boolean(s) && fs.existsSync(s.abs);
    const data = present ? readIcm(h, st, s) : emptyIcm('missing');
    return { data, meta: { unit: 'stages', complete: true, filesScanned: present ? 1 : 0, excluded: 0, truncated: false } };
  });
}

// ---------- project_inventory ----------
function sizeOf(abs) {
  try { return fs.statSync(abs).size; } catch (e) { return null; }
}

function projectInventory(h, st, args) {
  return withCoverage(st, () => {
    const byExt = new Map();
    let totalFiles = 0, totalBytes = 0;
    const r = forEachFile(h, st, args.glob, (f, s) => {
      const bytes = sizeOf(s.abs);
      if (bytes === null) return;
      const ext = path.extname(f).toLowerCase(), cur = byExt.get(ext) || [0, 0];
      byExt.set(ext, [cur[0] + 1, cur[1] + bytes]);
      totalFiles += 1;
      totalBytes += bytes;
    });
    const rows = [...byExt].map(([ext, v]) => [ext, v[0], v[1]]).sort((a, b) => h.cmpStr(a[0], b[0]));
    return { data: capList(h, st, rows), meta: baseMeta('files', r, { totalFiles, totalBytes }) };
  });
}

// ---------- duplicate_detection ----------
// Raggruppa i buffer identici byte per byte (gruppo = primo buffer + membri).
function confirmGroups(entries) {
  const groups = [];
  for (const e of entries) {
    const g = groups.find((x) => x.buf.equals(e.buf));
    if (g) g.paths.push(e.path);
    else groups.push({ buf: e.buf, paths: [e.path] });
  }
  return groups.filter((g) => g.paths.length > 1);
}

function hashBuckets(entries) {
  const buckets = new Map();
  for (const e of entries) {
    const key = crypto.createHash('sha256').update(e.buf).digest('hex');
    buckets.set(key, [...(buckets.get(key) || []), e]);
  }
  return buckets;
}

// Legge i candidati di una dimensione rispettando il tetto sui byte letti; null se superato.
function readCandidates(h, st, list, size, work) {
  const entries = [];
  for (const c of list) {
    work.bytes += size;
    if (work.bytes > MAX_WORK) { h.note(st.ctx, 'work_cap', 1); return null; }
    entries.push({ path: c.path, buf: h.readBytes(c.abs, size) });
  }
  return entries;
}

function duplicatesOfSize(h, st, list, size, work) {
  const entries = readCandidates(h, st, list, size, work);
  if (!entries) return [];
  const out = [];
  for (const [sha, bucket] of hashBuckets(entries)) {
    for (const g of confirmGroups(bucket)) out.push([sha, size, g.paths.sort((a, b) => h.cmpStr(a, b))]);
  }
  return out;
}

function duplicateDetection(h, st, args) {
  return withCoverage(st, () => {
    const bySize = new Map();
    const r = forEachFile(h, st, args.glob, (f, s) => {
      const size = sizeOf(s.abs);
      if (size === null || size < args.minBytes) return;
      if (size > h.FILE_MAX) { h.note(st.ctx, 'file_too_large', 1); return; }
      bySize.set(size, [...(bySize.get(size) || []), { path: f, abs: s.abs }]);
    });
    const work = { bytes: 0 };
    const same = [...bySize].filter(([, list]) => list.length > 1).sort((a, b) => a[0] - b[0]);
    const found = same.flatMap(([size, list]) => duplicatesOfSize(h, st, list, size, work));
    found.sort((a, b) => h.cmpStr(a[2][0], b[2][0]));
    const sameSize = same.reduce((a, [, list]) => a + list.length, 0);
    const confirmed = found.reduce((a, g) => a + g[2].length, 0);
    return { data: capList(h, st, found), meta: baseMeta('bytes', r, { sameSize, confirmed, groups: found.length }) };
  });
}

// ---------- symbol_refs e dependency_scan (tokenizzatore js-deps.cjs) ----------
// Legge i file del glob: i supportati (.js .cjs .mjs) tornano a visit(f, text), gli altri sono contati in unsupported.
function scanJs(h, st, glob, visit) {
  let unsupported = 0;
  const r = forEachFile(h, st, glob, (f, s) => {
    if (!jsDeps.isSupported(f)) { unsupported += 1; return; }
    const rd = readChecked(h, st.ctx, s);
    if (rd) visit(f, rd.text);
  });
  return { r, unsupported };
}

function symbolRefs(h, st, args) {
  return withCoverage(st, () => {
    const rows = [];
    const { r, unsupported } = scanJs(h, st, args.glob, (f, text) => {
      const textual = jsDeps.countTextual(text, args.symbol);
      const semantic = jsDeps.countIdent(jsDeps.tokenize(text), args.symbol);
      if (textual > 0 || semantic > 0) rows.push([f, textual, semantic]);
    });
    rows.sort((a, b) => h.cmpStr(a[0], b[0]));
    return { data: capList(h, st, rows), meta: baseMeta('occurrences', r, { languages: jsDeps.LANGUAGES, unsupported }) };
  });
}

// Componenti fortemente connesse (Tarjan): [[nodo,...]] con size >= 2 o self-loop, membri ordinati.
function tarjanState(h, adj) {
  return { h, adj, index: new Map(), low: new Map(), onStack: new Set(), stack: [], out: [], counter: 0 };
}

// Estrae dalla pila la componente di v; la registra se e' un ciclo.
function closeComponent(t, v) {
  const comp = [];
  let w;
  do { w = t.stack.pop(); t.onStack.delete(w); comp.push(w); } while (w !== v);
  if (comp.length > 1 || (t.adj.get(v) || []).includes(v)) t.out.push(comp.sort((a, b) => t.h.cmpStr(a, b)));
}

// Aggiorna low di v rispetto al vicino w (gia' visitato o appena visitato).
function relaxEdge(t, v, w) {
  if (!t.index.has(w)) { visitNode(t, w); t.low.set(v, Math.min(t.low.get(v), t.low.get(w))); }
  else if (t.onStack.has(w)) t.low.set(v, Math.min(t.low.get(v), t.index.get(w)));
}

function visitNode(t, v) {
  t.index.set(v, t.counter); t.low.set(v, t.counter); t.counter += 1;
  t.stack.push(v); t.onStack.add(v);
  for (const w of t.adj.get(v) || []) relaxEdge(t, v, w);
  if (t.low.get(v) === t.index.get(v)) closeComponent(t, v);
}

function cyclesOf(h, nodes, adj) {
  const t = tarjanState(h, adj);
  for (const v of nodes) if (!t.index.has(v)) visitNode(t, v);
  return t.out.sort((a, b) => h.cmpStr(a[0], b[0]));
}

const dedupe = (rows) => [...new Map(rows.map((r) => [JSON.stringify(r), r])).values()];

function classifyDeps(h, perFileDeps, files) {
  const edges = [], external = [], unresolved = [];
  for (const [f, deps] of perFileDeps) {
    for (const d of deps) {
      if (d.spec === null) { unresolved.push([f, d.line, d.kind]); continue; }
      if (!jsDeps.isRelative(d.spec)) { external.push([f, d.spec]); continue; }
      const to = jsDeps.resolveSpec(f, d.spec, files);
      if (to === null) unresolved.push([f, d.line, d.kind]);
      else edges.push([f, to, d.kind]);
    }
  }
  return { edges, external, unresolved };
}

const cmpRow = (h) => (a, b) => { for (let i = 0; i < a.length; i += 1) { const c = typeof a[i] === 'number' ? a[i] - b[i] : h.cmpStr(String(a[i]), String(b[i])); if (c) return c; } return 0; };

function dependencyScan(h, st, args) {
  return withCoverage(st, () => {
    const perFileDeps = [];
    const { r, unsupported } = scanJs(h, st, args.glob, (f, text) => perFileDeps.push([f, jsDeps.extractDeps(jsDeps.tokenize(text))]));
    const files = new Set(perFileDeps.map((p) => p[0]));
    const c = classifyDeps(h, perFileDeps, files);
    const sort = (rows) => dedupe(rows).sort(cmpRow(h));
    const edges = sort(c.edges);
    const adj = new Map();
    for (const [a, b] of edges) adj.set(a, [...(adj.get(a) || []), b]);
    const cycles = cyclesOf(h, [...files].sort((a, b) => h.cmpStr(a, b)), adj);
    const data = { edges: capList(h, st, edges), external: capList(h, st, sort(c.external)), unresolved: capList(h, st, sort(c.unresolved)), cycles: capList(h, st, cycles) };
    return { data, meta: baseMeta('edges', r, { languages: jsDeps.LANGUAGES, unsupported }) };
  });
}

module.exports = { jsonExtract, configCompare, icmSummary, projectInventory, duplicateDetection, symbolRefs, dependencyScan, isPointer, parsePointer, resolvePointer };
