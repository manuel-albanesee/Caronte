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

function checkShape(req) {
  if (typeof req.recipe !== 'string' || !Object.hasOwn(RECIPES, req.recipe)) return bad('ricetta sconosciuta');
  if (Object.hasOwn(req, 'steps')) return bad('recipe e steps sono alternativi');
  const extra = Object.keys(req).find((k) => k !== 'recipe' && !RECIPES[req.recipe].args.includes(k));
  return extra === undefined ? null : bad(`chiave non ammessa: ${extra}`);
}

const optInt = (req, key, lo, hi) => (req[key] === undefined || isInt(req[key], lo, hi) ? null : bad(`${key} non valido: intero ${lo}-${hi}`));
const optEnum = (req, key, values) => (req[key] === undefined || values.includes(req[key]) ? null : bad(`${key} non valido: ${values.join('|')}`));

function checkPatterns(req) {
  const p = req.patterns;
  if (!Array.isArray(p) || p.length < 1 || p.length > 10 || !p.every(isText)) return bad('patterns obbligatorio: 1-10 stringhe non vuote entro 200 caratteri');
  return new Set(p).size === p.length ? null : bad('patterns contiene duplicati');
}

const planGlob = (a) => ({ version: 1, steps: [{ id: 'f', tool: 'glob', args: { pattern: a.glob } }], output: 'f' });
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
    check: (r) => first(need(r, 'pattern'), need(r, 'glob'), optInt(r, 'limit', 1, 100)),
    args: (r) => ({ pattern: r.pattern, glob: r.glob, limit: r.limit === undefined ? DEFAULT_LIMIT : r.limit }),
    expand: planGrep,
  },
  file_stats: { check: (r) => need(r, 'glob'), args: (r) => pick(r, ['glob']), expand: planGlob },
  grep_count: {
    check: (r) => first(need(r, 'pattern'), need(r, 'glob'), optEnum(r, 'unit', ['lines', 'occurrences']), optInt(r, 'limit', 1, 100)),
    args: (r) => ({ ...pick(r, ['pattern', 'glob', 'limit']), unit: r.unit === undefined ? 'lines' : r.unit }),
    expand: planCount,
  },
  multi_grep: { check: (r) => first(checkPatterns(r), need(r, 'glob')), args: (r) => pick(r, ['patterns', 'glob']), expand: planGlob },
  file_headers: {
    check: (r) => first(need(r, 'glob'), optInt(r, 'lines', 1, 20)),
    args: (r) => ({ glob: r.glob, lines: r.lines === undefined ? 1 : r.lines }),
    expand: planGlob,
  },
  file_sections: {
    check: (r) => first(need(r, 'path'), need(r, 'start'), r.end === undefined ? null : need(r, 'end'), optEnum(r, 'mode', ['first', 'all'])),
    args: (r) => ({ ...pick(r, ['path', 'start', 'end']), mode: r.mode === undefined ? 'all' : r.mode }),
    expand: planRead,
  },
  log_summary: {
    check: (r) => first(need(r, 'path'), r.format === 'iso8601' ? null : bad('format obbligatorio: iso8601')),
    args: (r) => pick(r, ['path', 'format']),
    expand: planRead,
  },
};

function compileRecipe(req) {
  if (req === null || typeof req !== 'object' || Array.isArray(req)) return bad('richiesta ricetta non valida');
  const shape = checkShape(req);
  if (shape) return shape;
  const t = TABLE[req.recipe], e = t.check(req);
  if (e) return e;
  const args = t.args(req);
  return { ok: true, id: req.recipe, revision: RECIPES[req.recipe].revision, args, plan: t.expand(args) };
}

module.exports = { compileRecipe };
