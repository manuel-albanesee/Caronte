'use strict';
// Il catalogo è locale e non conferisce autorizzazioni operative.
const RECIPES = Object.freeze({
  analysis: Object.freeze({ version: 1, capabilities: Object.freeze(['read']), required: Object.freeze(['files', 'expected', 'verify']), stages: Object.freeze(['analysis']) }),
  change: Object.freeze({ version: 1, capabilities: Object.freeze(['read', 'write', 'test', 'review']), required: Object.freeze(['files', 'expected', 'verify', 'outputs']), stages: Object.freeze(['analysis', 'implementation', 'test', 'review']) }),
});
function validateIntent(intent) {
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) throw Error('Intenzione non valida');
  const recipe = Object.hasOwn(RECIPES, intent.recipe) && RECIPES[intent.recipe];
  if (!recipe || intent.version !== recipe.version) throw Error('Ricetta o versione sconosciuta');
  const allowed = new Set(['recipe', 'version', ...recipe.required]);
  if (Object.keys(intent).some(k => !allowed.has(k))) throw Error('Campo non consentito');
  for (const key of recipe.required) {
    const value = intent[key];
    if (['files', 'outputs'].includes(key)) {
      if (!Array.isArray(value) || !value.length || value.some(x => typeof x !== 'string' || !x.trim())) throw Error('Campo obbligatorio: ' + key);
    } else if (typeof value !== 'string' || !value.trim()) throw Error('Campo obbligatorio: ' + key);
  }
  return recipe;
}
module.exports = { RECIPES, validateIntent };
