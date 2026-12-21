'use strict';
// Validazione degli argomenti di una ricetta ed espansione nel piano v1 equivalente (riferimento).
const { RECIPES } = require('./recipes.cjs');

const MAX_TEXT = 200;
const DEFAULT_LIMIT = 10;
const bad = (message) => ({ ok: false, message });
const isText = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT;

function checkShape(req) {
  const r = RECIPES[req.recipe];
  if (typeof req.recipe !== 'string' || !Object.hasOwn(RECIPES, req.recipe)) return bad('ricetta sconosciuta');
  if (Object.hasOwn(req, 'steps')) return bad('recipe e steps sono alternativi');
  const extra = Object.keys(req).find((k) => k !== 'recipe' && !r.args.includes(k));
  return extra === undefined ? null : bad(`chiave non ammessa: ${extra}`);
}

function checkArgs(req) {
  if (!isText(req.pattern)) return bad('pattern obbligatorio: stringa non vuota entro 200 caratteri');
  if (!isText(req.glob)) return bad('glob obbligatorio: stringa non vuota entro 200 caratteri');
  if (req.limit !== undefined && !(Number.isInteger(req.limit) && req.limit >= 1 && req.limit <= 100)) return bad('limit non valido: intero 1-100');
  return null;
}

function expand(args) {
  return {
    version: 1,
    steps: [
      { id: 'g', tool: 'grep', args: { pattern: args.pattern, glob: args.glob } },
      { id: 'by', op: 'group', from: 'g', by: 'path', aggregates: { n: { fn: 'count' } } },
      { id: 's', op: 'sort', from: 'by', by: [{ field: 'n', order: 'desc' }, { field: 'key', order: 'asc' }] },
      { id: 't', op: 'take', from: 's', n: args.limit },
    ],
    output: 't',
  };
}

function compileRecipe(req) {
  if (req === null || typeof req !== 'object' || Array.isArray(req)) return bad('richiesta ricetta non valida');
  const e = checkShape(req) || checkArgs(req);
  if (e) return e;
  const args = { pattern: req.pattern, glob: req.glob, limit: req.limit === undefined ? DEFAULT_LIMIT : req.limit };
  return { ok: true, id: req.recipe, revision: RECIPES[req.recipe].revision, args, plan: expand(args) };
}

module.exports = { compileRecipe };
