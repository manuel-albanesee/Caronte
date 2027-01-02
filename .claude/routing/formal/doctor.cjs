'use strict';
// caronte formal doctor: mostra modalità, fonti e capacità. Non avvia strumenti e non scrive nulla: di Z3 controlla l'impronta.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadPolicy } = require('./config.cjs');
const { locateZ3 } = require('./z3.cjs');

const MODES = { off: 'disattivata', observe: 'osservazione', enforce: 'blocco' };
const INSTALL = 'node tools/formal-tools/formal-tools.cjs install';
const toolsDir = (env, home) => env.CARONTE_FORMAL_TOOLS || path.join(home, '.caronte', 'formal-tools');

const Z3_STATES = { FV_Z3_MISSING: 'mancante', FV_Z3_ALTERED: 'alterato' };
function capabilitiesOf({ root, env, home, exists, z3 }) {
  return {
    planner: exists(path.join(root, '.claude', 'routing', 'formal', 'planner.cjs')),
    strumenti: exists(path.join(root, 'tools', 'formal-tools', 'formal-tools.cjs')) && exists(toolsDir(env, home)),
    z3: Z3_STATES[z3.code] ?? 'verificato',
  };
}
// Requisiti che la modalità di blocco pretende; in osservazione sono solo segnalati.
function missingRequirements(policy, capabilities) {
  if (policy.effective.mode !== 'enforce') return [];
  const missing = [];
  if (!capabilities.planner) missing.push('planner');
  if (!capabilities.strumenti) missing.push('strumenti formali');
  if (capabilities.z3 !== 'verificato') missing.push('Z3');
  if (policy.source.host !== 'valida') missing.push('policy host');
  return missing;
}
function diagnose(options) {
  const { root, env = process.env, home = os.userInfo().homedir,
    hostPath = Object.hasOwn(options, 'home') ? undefined : '/etc/caronte/formal/policy.json',
    exists = fs.existsSync, z3 = locateZ3({ env, home }) } = options;
  const policy = loadPolicy({ root, env, home, hostPath });
  const capabilities = capabilitiesOf({ root, env, home, exists, z3 });
  const missing = missingRequirements(policy, capabilities);
  const writeGate = require('./effects.cjs').inspectEffect(root, 'host.apply');
  return {
    ok: missing.length === 0, mode: policy.effective.mode, source: policy.source, effective: policy.effective, digest: policy.digest,
    diagnostics: policy.diagnostics, capabilities, adapters: [], missing, hostStatus: policy.hostStatus, writeGate,
  };
}

const PROBLEMS = {
  FV_CONFIG_PARSE: () => 'file illeggibile o JSON non valido',
  FV_CONFIG_DUPLICATE: item => 'chiave ripetuta «' + item.field + '»',
  FV_CONFIG_VERSION: () => 'schemaVersion mancante o non supportata',
  FV_CONFIG_UNKNOWN_KEY: item => 'campo sconosciuto «' + item.field + '»',
  FV_CONFIG_TYPE: item => 'tipo sbagliato per «' + item.field + '»',
  FV_CONFIG_RANGE: item => 'valore non ammesso per «' + item.field + '»',
  FV_CONFIG_LIMIT: () => 'file troppo grande o troppo annidato',
  FV_CONFIG_REQUIRED: item => 'campo obbligatorio «' + item.field + '» mancante',
  FV_CONFIG_HOST_ONLY: item => 'campo riservato all’host «' + item.field + '»',
  FV_IDENTITY: () => 'il percorso deve essere assoluto e fuori dal repository',
};
const SOURCES = { host: 'Policy host', locale: 'Configurazione locale' };
const EFFECTS = { off: 'ignorato', observe: 'ignorato in osservazione', enforce: 'operazioni protette negate' };
function describe(item, mode) {
  if (item.code === 'FV_POLICY_MISSING') return 'Policy host assente: uso i valori predefiniti' + (mode === 'observe' ? ' in osservazione' : '');
  if (item.code === 'FV_CONFIG_LOOSER') return 'Valore locale meno restrittivo dell\'host per ' + item.field + ': uso ' + item.used;
  return SOURCES[item.source] + ': ' + PROBLEMS[item.code](item) + ' (' + item.code + '), ' + EFFECTS[mode];
}
function render(report) {
  const { planner, strumenti, z3 } = report.capabilities;
  return [
    'Modalità effettiva: ' + MODES[report.mode] + ' (host: ' + report.source.host + ', locale: ' + report.source.local + ')',
    'Digest della policy: ' + report.digest,
    'Planner TLA+/Z3: obbligatorio, ' + (planner ? 'disponibile' : 'non ancora disponibile in questa versione'),
    'Strumenti formali: ' + (strumenti ? 'installati' : 'non installati; comando: ' + INSTALL),
    'Z3: ' + z3 + (z3 === 'verificato' ? '' : ', nessun piano può essere dimostrato'),
    'Controlli collegati agli hook: ' + (report.adapters.join(', ') || 'nessuno'),
    ...report.diagnostics.map(item => describe(item, report.mode)),
    ...report.missing.map(name => 'Requisito attivo assente: ' + name + ' (modalità enforce)'),
    ...(report.writeGate ? ['Scrittura protetta: ' + (report.writeGate.allowed ? 'ammessa' : 'negata (' + report.writeGate.code + ')') + '; verificatori: ' + report.writeGate.requiredVerifiers.join(', ')] : []),
  ].join('\n');
}
module.exports = { diagnose, render };
