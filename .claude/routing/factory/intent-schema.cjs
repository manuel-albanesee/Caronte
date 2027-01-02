'use strict';
const { RECIPES, READ_DAG } = require('./recipes.cjs');
const { parseStrictJson } = require('../formal/config.cjs');
const { makeIntent } = require('./domain.cjs');
function fieldSchema(k) {
  if (k === 'stages') return { type: 'array', minItems: 1, maxItems: 32, items: { type: 'object', additionalProperties: false, properties: { id: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,80}$' }, dependsOn: { type: 'array', uniqueItems: true, items: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,80}$' } }, reservation: { type: 'string', pattern: '^[\\w.-]{1,80}$' } }, required: ['id', 'dependsOn'] } };
  if (['files', 'outputs'].includes(k)) return { type: 'array', minItems: 1, items: { type: 'string', minLength: 1, pattern: '\\S' } };
  return { type: 'string', minLength: 1, pattern: '\\S' };
}
function schema() {
  return { oneOf: [...Object.entries(RECIPES), ['analysis', READ_DAG]].map(([name, recipe]) => ({ type: 'object', additionalProperties: false,
    properties: Object.fromEntries([['recipe', { const: name }], ['version', { const: recipe.version }], ...recipe.required.map(k => [k, fieldSchema(k)])]),
    required: ['recipe', 'version', ...recipe.required] })) };
}
function parseIntent(text) { const result = parseStrictJson(text); if (!result.ok) throw Error('JSON non valido: ' + result.code); return makeIntent(result.value); }
module.exports = { schema, parseIntent };
