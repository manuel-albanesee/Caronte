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
const READ_DAG = Object.freeze({ version: 2, capabilities: Object.freeze(['read']), required: Object.freeze(['files', 'expected', 'verify', 'stages']), allowedOutputs: Object.freeze(['stage/output.md']) });
function validateReadStages(stages) {
  if (!Array.isArray(stages) || !stages.length || stages.length > 32) throw Error('Fasi di lettura non valide');
  const seen = new Set();
  for (const stage of stages) {
    if (!stage || typeof stage !== 'object' || Array.isArray(stage) || Object.keys(stage).some(k => !['id', 'dependsOn', 'reservation'].includes(k)) || typeof stage.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(stage.id) || seen.has(stage.id) || !Array.isArray(stage.dependsOn) || new Set(stage.dependsOn).size !== stage.dependsOn.length || stage.dependsOn.some(id => !seen.has(id)) || (stage.reservation !== undefined && (typeof stage.reservation !== 'string' || !/^[\w.-]{1,80}$/.test(stage.reservation)))) throw Error('Fase di lettura non valida');
    seen.add(stage.id);
  }
}
function validateIntent(intent) {
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) throw Error('Intenzione non valida');
  const recipe = intent.recipe === 'analysis' && intent.version === 2 ? READ_DAG : typeof intent.recipe === 'string' && Object.hasOwn(RECIPES, intent.recipe) && RECIPES[intent.recipe];
  if (!recipe || !Number.isSafeInteger(intent.version) || intent.version !== recipe.version) throw Error('Ricetta o versione sconosciuta');
  if (intent.recipe === 'change') validateReviewPolicy(recipe);
  // Version 1 has no structured DAG or resource reservation semantics.
  for (const key of intent.version === 1 ? ['requirements', 'stages', 'dependsOn', 'reservation'] : ['requirements', 'dependsOn', 'reservation']) {
    if (Object.hasOwn(intent, key)) throw Error('Intenzione non supportata: ' + key + ' non è rappresentabile nella ricetta versione 1');
  }
  const allowed = new Set(['recipe', 'version', ...recipe.required]);
  if (Object.keys(intent).some(k => !allowed.has(k))) throw Error('Campo non consentito');
  for (const key of recipe.required) {
    const value = intent[key];
    if (key === 'stages') {
      validateReadStages(value);
    } else if (['files', 'outputs'].includes(key)) {
      if (!Array.isArray(value) || !value.length || value.some(x => typeof x !== 'string' || !x.trim())) throw Error('Campo obbligatorio: ' + key);
    } else if (typeof value !== 'string' || !value.trim()) throw Error('Campo obbligatorio: ' + key);
  }
  return recipe;
}
module.exports = { RECIPES, READ_DAG, validateIntent, validateReviewPolicy };
