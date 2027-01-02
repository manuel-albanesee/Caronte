'use strict';
// Il catalogo è locale e non conferisce autorizzazioni operative.
const RECIPES = Object.freeze({
  analysis: Object.freeze({ version: 1, capabilities: Object.freeze(['read']), required: Object.freeze(['files', 'expected', 'verify']), allowedOutputs: Object.freeze(['analysis/output.md']), stages: Object.freeze(['analysis']) }),
  change: Object.freeze({ version: 1, capabilities: Object.freeze(['read', 'write', 'test', 'review']), required: Object.freeze(['files', 'expected', 'verify', 'outputs']), allowedOutputs: Object.freeze(['declared', 'analysis/output.md', 'test/output.md', 'review/output.md']), reviewPolicy: Object.freeze({ writerRole: 'implementer', reviewerRole: 'reviewer', writerProfile: 'implementazione-sonnet', reviewerProfile: 'ricerca-haiku', dependsOn: 'test' }), stages: Object.freeze(['analysis', 'implementation', 'test', 'review']) }),
});
function validateReviewPolicy(recipe) {
  const p = recipe && recipe.reviewPolicy;
  if (!p || typeof p.writerRole !== 'string' || !p.writerRole.trim() || typeof p.reviewerRole !== 'string' || !p.reviewerRole.trim() || p.writerRole === p.reviewerRole || typeof p.writerProfile !== 'string' || !p.writerProfile.trim() || typeof p.reviewerProfile !== 'string' || !p.reviewerProfile.trim() || p.writerProfile === p.reviewerProfile || p.dependsOn !== 'test' || !Array.isArray(recipe.stages) || recipe.stages.indexOf('review') !== recipe.stages.indexOf('test') + 1 || recipe.stages.indexOf('test') < 0) throw Error('Politica di revisione indipendente non valida');
  return true;
}
function validateIntent(intent) {
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) throw Error('Intenzione non valida');
  const recipe = typeof intent.recipe === 'string' && Object.hasOwn(RECIPES, intent.recipe) && RECIPES[intent.recipe];
  if (!recipe || !Number.isSafeInteger(intent.version) || intent.version !== recipe.version) throw Error('Ricetta o versione sconosciuta');
  if (intent.recipe === 'change') validateReviewPolicy(recipe);
  // Version 1 has no structured DAG or resource reservation semantics.
  for (const key of ['requirements', 'stages', 'dependsOn', 'reservation']) {
    if (Object.hasOwn(intent, key)) throw Error('Intenzione non supportata: ' + key + ' non è rappresentabile nella ricetta versione 1');
  }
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
module.exports = { RECIPES, validateIntent, validateReviewPolicy };
