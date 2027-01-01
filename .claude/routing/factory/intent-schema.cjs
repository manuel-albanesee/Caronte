'use strict';
const { RECIPES } = require('./recipes.cjs');
const { parseStrictJson } = require('../formal/config.cjs');
const { makeIntent } = require('./domain.cjs');
function schema() {
  return { oneOf: Object.entries(RECIPES).map(([name, recipe]) => ({ type: 'object', additionalProperties: false,
    properties: Object.fromEntries([['recipe', { const: name }], ['version', { const: recipe.version }], ...recipe.required.map(k => [k, ['files', 'outputs'].includes(k) ? { type: 'array', minItems: 1, items: { type: 'string', minLength: 1, pattern: '\\S' } } : { type: 'string', minLength: 1, pattern: '\\S' }])]),
    required: ['recipe', 'version', ...recipe.required] })) };
}
function parseIntent(text) { const result = parseStrictJson(text); if (!result.ok) throw Error('JSON non valido: ' + result.code); return makeIntent(result.value); }
module.exports = { schema, parseIntent };
