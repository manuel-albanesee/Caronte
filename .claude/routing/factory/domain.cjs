'use strict';
const { validateIntent } = require('./recipes.cjs');
const { canonicalize } = require('../formal/config.cjs');
/** @typedef {{recipe:'analysis',version:1,files:string[],expected:string,verify:string}} ReadIntent */
/** @typedef {{recipe:'change',version:1,files:string[],expected:string,verify:string,outputs:string[]}} ChangeIntent */
const branded = new WeakSet();
function freeze(value) { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function makeIntent(raw) {
  validateIntent(raw);
  const value = freeze(JSON.parse(canonicalize(raw)));
  branded.add(value); return value;
}
function requireIntent(value) {
  if (!branded.has(value)) throw Error('Intenzione non costruita dal validatore');
  validateIntent(value); return value;
}
const schedules = new WeakSet();
function makeVerifiedPlan(input) {
  const { makeSchedule } = require('../formal/schedule.cjs');
  const value = freeze(makeSchedule(input)); schedules.add(value); return value;
}
function requireVerifiedPlan(value) {
  if (!schedules.has(value)) throw Error('Piano non verificato dal costruttore');
  return value;
}
// Un testimone valido non è una decisione di ammissione; manca il modulo host.
function makeAdmittedDecision() { throw Error('Ammissione host non disponibile'); }
module.exports = { makeIntent, requireIntent, makeVerifiedPlan, requireVerifiedPlan, makeAdmittedDecision };

