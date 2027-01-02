'use strict';
const { validateIntent } = require('./recipes.cjs');
const { canonicalize, parseStrictJson } = require('../formal/config.cjs');
/** @typedef {{recipe:'analysis',version:1,files:string[],expected:string,verify:string}} ReadIntent */
/** @typedef {{recipe:'change',version:1,files:string[],expected:string,verify:string,outputs:string[]}} ChangeIntent */
/** @typedef {{recipe:'analysis',version:2,files:string[],expected:string,verify:string,stages:{id:string,dependsOn:string[],reservation?:string}[]}} ReadDagIntent */
/** @typedef {ReadIntent|ChangeIntent|ReadDagIntent} Intent */
const intents = new WeakSet(), plans = new WeakSet(), decisions = new WeakSet();
function freeze(value) { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function copy(value) { return JSON.parse(canonicalize(value)); }
function parse(text) {
  const result = parseStrictJson(text, { maxBytes: 1048576, maxDepth: 64 });
  if (!result.ok) throw Error('Dati serializzati non validi');
  return result.value;
}
/** @param {Intent} raw @returns {Intent} */
function makeIntent(raw) {
  validateIntent(raw);
  const value = freeze(copy(raw));
  validateIntent(value); intents.add(value); return value;
}
function requireIntent(value) {
  if (!intents.has(value)) throw Error('Intenzione non costruita dal validatore');
  validateIntent(value); return value;
}
// Verifica il testimone rispetto agli input; non pubblica o autorizza uno schedule.
function makeVerifiedPlan(input) {
  const { makeSchedule } = require('../formal/schedule.cjs');
  const value = freeze(makeSchedule(input)); plans.add(value); return value;
}
function requireVerifiedPlan(value) {
  if (!plans.has(value)) throw Error('Piano non verificato dal costruttore');
  return value;
}
// La decisione richiede il riferimento host protetto e la rivalidazione delle premesse.
function makeAdmittedDecision(expected) {
  const { revalidateProtectedReference } = require('../formal/admission.cjs');
  const checked = revalidateProtectedReference(expected);
  const value = freeze(copy(checked.admission)); decisions.add(value); return value;
}
function requireAdmittedDecision(value) {
  if (!decisions.has(value)) throw Error('Decisione non costruita dal modulo host');
  require('../formal/admission.cjs').revalidateProtectedReference(value);
  return value;
}
function loadIntent(text) { return makeIntent(parse(text)); }
// Il chiamante deve fornire gli input correnti attendibili; il JSON salvato non li attesta.
function loadVerifiedPlan(text, trustedInput) {
  const saved = parse(text), checked = makeVerifiedPlan(trustedInput);
  if (canonicalize(saved) !== canonicalize(checked)) throw Error('Piano serializzato divergente');
  return checked;
}
function loadAdmittedDecision(text) { return makeAdmittedDecision(parse(text)); }
module.exports = { makeIntent, requireIntent, makeVerifiedPlan, requireVerifiedPlan, makeAdmittedDecision, requireAdmittedDecision, loadIntent, loadVerifiedPlan, loadAdmittedDecision };
