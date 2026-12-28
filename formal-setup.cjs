'use strict';
// TLA+ e Z3 sulla macchina: li prepara solo la CLI (install-project e update), mai un hook né l'avvio di una sessione.
// Entrambi sono obbligatori. Java serve soltanto a TLA+, cioè al gate di sviluppo: se manca si segnala e basta.
const formalTools = require('./tools/formal-tools/formal-tools.cjs');

const JAVA_HINT = 'Java 11 o superiore assente: Z3 e il planner funzionano, il gate TLA+ di sviluppo no.';
function planFormal({ tools = formalTools } = {}) {
  const { tools: found } = tools.check();
  const java = found.java;
  const state = file => (file ? 'present' : 'planned');
  const report = { status: state(found.z3 && found.jar), z3: state(found.z3), tla: state(found.jar), java: java ? 'present' : 'missing' };
  return java ? report : { ...report, warning: JAVA_HINT };
}
function setupFormal({ dry = false, progress, tools = formalTools } = {}) {
  const report = planFormal({ tools });
  if (report.status === 'present' || dry) return report;
  progress?.('TLA+ e Z3: scarico e verifico le versioni fissate.', undefined, 'TLA+ e Z3', 0);
  try { tools.install(); } catch (error) { return { ...report, status: 'unavailable', error: 'TLA+ e Z3: ' + error.message }; }
  progress?.('TLA+ e Z3: installazione verificata.', undefined, 'TLA+ e Z3', 100);
  return { ...planFormal({ tools }), status: 'installed' };
}
module.exports = { planFormal, setupFormal };
