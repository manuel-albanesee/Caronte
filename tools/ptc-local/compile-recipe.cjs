'use strict';
// Validazione degli argomenti di una ricetta ed espansione nel piano v1 (riferimento).
// Per le ricette senza piano v1 equivalente il piano espanso e' minimo (glob o readFile) e serve solo a fissare i limiti.
const { RECIPES } = require('./recipes.cjs');

const MAX_TEXT = 200;
const DEFAULT_LIMIT = 10;
const bad = (message) => ({ ok: false, message });
const isText = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const need = (req, key) => (isText(req[key]) ? null : bad(`${key} obbligatorio: stringa non vuota entro 200 caratteri`));
const first = (...errs) => errs.find((e) => e) || null;
const POINTER_RE = /^(?:\/(?:[^~/]|~[01])*)*$/;
// Pointer RFC 6901: la stringa vuota (radice) e' ammessa.
const checkPointer = (p) => (typeof p === 'string' && p.length <= MAX_TEXT && POINTER_RE.test(p) ? null : bad('pointer non valido: JSON pointer RFC 6901 entro 200 caratteri'));

function checkShape(req) {
  if (typeof req.recipe !== 'string' || !Object.hasOwn(RECIPES, req.recipe)) return bad('ricetta sconosciuta');
  if (Object.hasOwn(req, 'steps')) return bad('recipe e steps sono alternativi');
  if (Object.hasOwn(req, 'store') && req.store !== true) return bad('store non valido: solo true');
  const extra = Object.keys(req).find((k) => k !== 'recipe' && k !== 'store' && !RECIPES[req.recipe].args.includes(k));
  return extra === undefined ? null : bad(`chiave non ammessa: ${extra}`);
}

// Vincoli dichiarati una volta per ricetta e argomento: usati da check e dalla descrizione di ptc_run.
const CONSTRAINTS = {
  grep_rank: { limit: { int: [1, 100] } },
  grep_count: { unit: { enum: ['lines', 'occurrences'] }, limit: { int: [1, 100] } },
  multi_grep: { output: { enum: ['counts', 'text'] } },
  file_headers: { lines: { int: [1, 20] } },
  file_sections: { mode: { enum: ['first', 'all'] } },
  log_summary: { format: { enum: ['iso8601'] } },
  duplicate_detection: { minBytes: { int: [0, 262144] } },
};
const describeConstraint = (c) => (c.int ? c.int.join('-') : c.enum.join('|'));
const optInt = (req, key, [lo, hi]) => (req[key] === undefined || isInt(req[key], lo, hi) ? null : bad(`${key} non valido: intero ${lo}-${hi}`));
const optEnum = (req, key, values) => (req[key] === undefined || values.includes(req[key]) ? null : bad(`${key} non valido: ${values.join('|')}`));
const optC = (req, recipe, key) => {
  const c = CONSTRAINTS[recipe][key];
  return c.int ? optInt(req, key, c.int) : optEnum(req, key, c.enum);
};

function checkPatterns(req) {
  const p = req.patterns;
  if (!Array.isArray(p) || p.length < 1 || p.length > 10 || !p.every(isText)) return bad('patterns obbligatorio: 1-10 stringhe non vuote entro 200 caratteri');
  return new Set(p).size === p.length ? null : bad('patterns contiene duplicati');
}

// match opzionale: se presente, stringa non vuota (anche null e' errore).
const checkMatch = (req) => (req.match === undefined || (typeof req.match === 'string' && req.match.length > 0) ? null : bad('match non valido: stringa non vuota'));

const planGlob =(a) => ({ version: 1, steps: [{ id: 'f', tool: 'glob', args: { pattern: a.glob } }], output: 'f' });
const planRead = (a) => ({ version: 1, steps: [{ id: 'f', tool: 'readFile', args: { path: a.path } }], output: 'f' });
function planGrep(a) {
  return {
    version: 1,
    steps: [
      { id: 'g', tool: 'grep', args: { pattern: a.pattern, glob: a.glob } },
      { id: 'by', op: 'group', from: 'g', by: 'path', aggregates: { n: { fn: 'count' } } },
      { id: 's', op: 'sort', from: 'by', by: [{ field: 'n', order: 'desc' }, { field: 'key', order: 'asc' }] },
      { id: 't', op: 'take', from: 's', n: a.limit },
    ],
    output: 't',
  };
}
const planCount = (a) => ({ version: 1, steps: [{ id: 'g', tool: 'grep', args: { pattern: a.pattern, glob: a.glob } }], output: 'g' });

const pick = (req, keys) => Object.fromEntries(keys.filter((k) => req[k] !== undefined).map((k) => [k, req[k]]));

// id -> {check: errore|null, args: normalizzazione con default, expand: piano v1}
const TABLE = {
  grep_rank: {
    check: (r) => first(need(r, 'pattern'), need(r, 'glob'), optC(r, 'grep_rank', 'limit')),
    args: (r) => ({ pattern: r.pattern, glob: r.glob, limit: r.limit === undefined ? DEFAULT_LIMIT : r.limit }),
    expand: planGrep,
  },
  file_stats: { check: (r) => need(r, 'glob'), args: (r) => pick(r, ['glob']), expand: planGlob },
  grep_count: {
    check: (r) => first(need(r, 'pattern'), need(r, 'glob'), optC(r, 'grep_count', 'unit'), optC(r, 'grep_count', 'limit')),
    args: (r) => ({ ...pick(r, ['pattern', 'glob', 'limit']), unit: r.unit === undefined ? 'lines' : r.unit }),
    expand: planCount,
  },
  multi_grep: {
    check: (r) => first(checkPatterns(r), need(r, 'glob'), optC(r, 'multi_grep', 'output')),
    args: (r) => ({ ...pick(r, ['patterns', 'glob']), output: r.output === undefined ? 'counts' : r.output }),
    expand: planGlob,
  },
  file_headers: {
    check: (r) => first(need(r, 'glob'), optC(r, 'file_headers', 'lines'), checkMatch(r)),
    args: (r) => ({ glob: r.glob, lines: r.lines === undefined ? 1 : r.lines, ...(r.match === undefined ? {} : { match: r.match }) }),
    expand: planGlob,
  },
  file_sections: {
    check: (r) => first(need(r, 'path'), need(r, 'start'), r.end === undefined ? null : need(r, 'end'), optC(r, 'file_sections', 'mode')),
    args: (r) => ({ ...pick(r, ['path', 'start', 'end']), mode: r.mode === undefined ? 'all' : r.mode }),
    expand: planRead,
  },
  log_summary: {
    check: (r) => first(need(r, 'path'), CONSTRAINTS.log_summary.format.enum.includes(r.format) ? null : bad('format obbligatorio: iso8601')),
    args: (r) => pick(r, ['path', 'format']),
    expand: planRead,
  },
  json_extract: { check: (r) => first(need(r, 'glob'), checkPointer(r.pointer, true)), args: (r) => pick(r, ['glob', 'pointer']), expand: planGlob },
  config_compare: {
    check: (r) => first(need(r, 'left'), need(r, 'right'), r.pointer === undefined ? null : checkPointer(r.pointer, true)),
    args: (r) => ({ left: r.left, right: r.right, pointer: r.pointer === undefined ? '' : r.pointer }),
    expand: (a) => ({ version: 1, steps: [{ id: 'f', tool: 'readFile', args: { path: a.left } }], output: 'f' }),
  },
  icm_summary: {
    check: (r) => need(r, 'run'),
    args: (r) => pick(r, ['run']),
    expand: (a) => ({ version: 1, steps: [{ id: 'f', tool: 'icmStatus', args: { run: a.run } }], output: 'f' }),
  },
  duplicate_detection: {
    check: (r) => first(need(r, 'glob'), optC(r, 'duplicate_detection', 'minBytes')),
    args: (r) => ({ glob: r.glob, minBytes: r.minBytes === undefined ? 1 : r.minBytes }),
    expand: planGlob,
  },
  project_inventory: {
    check: (r) => (r.glob === undefined ? null : need(r, 'glob')),
    args: (r) => ({ glob: r.glob === undefined ? '**' : r.glob }),
    expand: planGlob,
  },
  symbol_refs: {
    check: (r) => first(need(r, 'glob'), (typeof r.symbol === 'string' && r.symbol.length <= 200 && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(r.symbol)) ? null : bad('symbol deve essere un identificatore (max 200)')),
    args: (r) => pick(r, ['glob', 'symbol']),
    expand: planGlob,
  },
  dependency_scan: {
    check: (r) => need(r, 'glob'),
    args: (r) => pick(r, ['glob']),
    expand: planGlob,
  },
};

function compileRecipe(req) {
  if (req === null || typeof req !== 'object' || Array.isArray(req)) return bad('richiesta ricetta non valida');
  const shape = checkShape(req);
  if (shape) return shape;
  const t = TABLE[req.recipe], e = t.check(req);
  if (e) return e;
  const args = t.args(req);
  const out = { ok: true, id: req.recipe, revision: RECIPES[req.recipe].revision, args, plan: t.expand(args) };
  if (req.store === true) out.store = true;
  return out;
}

module.exports = { compileRecipe, CONSTRAINTS, describeConstraint };
