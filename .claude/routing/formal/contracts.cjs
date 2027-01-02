'use strict';
// Decisioni formali pure: nessun effetto collaterale, nessuna lettura dal disco.
// Una regola nuova può solo negare di più: un diniego storico resta sempre un diniego (F09).
const allow = { effect: 'allow', ruleId: 'R-OK', reasonCode: 'FV_OK' };
const outcome = (effect, ruleId, reasonCode) => ({ effect, ruleId, reasonCode });
const text = value => typeof value === 'string' && value.trim().length > 0;
// FV_CONFIG_LOOSER non rende incerta la policy: vale già il valore dell'host.
const blocking = diagnostics => diagnostics.find(item => item.code !== 'FV_CONFIG_LOOSER');

function decide(snapshot, request) {
  const policy = snapshot?.policy;
  if (!policy || !Array.isArray(policy.diagnostics)) return outcome('indeterminate', 'R-POL-00', 'FV_POLICY_UNKNOWN');
  const problem = blocking(policy.diagnostics);
  if (problem) return outcome('deny', 'R-POL-01', problem.code);
  if (!text(request?.session) || !text(request.agent)) return outcome('deny', 'R-ID-01', 'FV_IDENTITY');
  return allow;
}
function compose(historical, formal, mode) {
  const before = historical === 'allow' ? 'allow' : 'deny';
  const after = formal === 'allow' ? 'allow' : 'deny';
  if (mode === 'off') return { final: before, divergence: false };
  // Una modalità sconosciuta vale come il blocco: non deve allargare i permessi.
  const final = mode !== 'observe' && after === 'deny' ? 'deny' : before;
  return { final, divergence: before !== after };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const GRANT_FIELDS = {
  schemaVersion: value => value === 2 || value === 3,
  id: value => typeof value === 'string' && UUID.test(value),
  session: text,
  generation: value => typeof value === 'string' && /^(0|[1-9]\d{0,18})$/.test(value),
  revision: value => Number.isSafeInteger(value) && value >= 0,
  phase: value => ['OPEN', 'BOUND', 'DRAINING'].includes(value),
  requestId: text,
  requestDigest: value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value),
};
const date = value => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const operation = value => plain(value) && Object.keys(value).sort().join() === 'at,kind,tool' && date(value.at) && text(value.tool) && ['edit', 'shell'].includes(value.kind);
const processRecord = value => plain(value) && Object.keys(value).sort().join() === 'at,host,pid,startId' && date(value.at) && text(value.host) &&
  Number.isSafeInteger(value.pid) && value.pid > 0 && (value.startId === null || text(value.startId));
const validScheduleBinding = value => plain(value) && Object.keys(value).sort().join() === 'revision,runId,solutionDigest,taskId' &&
  text(value.runId) && text(value.taskId) && Number.isSafeInteger(value.revision) && value.revision >= 0 &&
  typeof value.solutionDigest === 'string' && /^[a-f0-9]{64}$/.test(value.solutionDigest);
const mapOf = valid => value => plain(value) && Object.values(value).every(valid);
// Campi facoltativi: operazioni ammesse e non ancora concluse (per tool_use_id) e processi di test avviati (per esecuzione).
const hostOperations = value => plain(value) && Object.keys(value).length <= 512 && Object.entries(value).every(([key, status]) => /^[A-Za-z0-9_:.-]{1,128}$/.test(key) && ['active', 'done'].includes(status));
const OPTIONAL_FIELDS = { inFlight: mapOf(operation), procs: mapOf(processRecord), revoked: value => value === true, hostOperations };
// agent è presente se la delega è legata, assente se è aperta; in chiusura valgono entrambi i casi.
function agentFits(value) {
  const present = Object.hasOwn(value, 'agent');
  if (present && !text(value.agent)) return false;
  return value.phase === 'DRAINING' || present === (value.phase === 'BOUND');
}
// v2 non contiene ammissione; v3 lega il certificato completo a richiesta e generazione.
// In entrambi i formati sono ammessi solo i campi dichiarati.
function validateGrant(value) {
  if (!plain(value)) return { ok: false, field: '' };
  const wrong = Object.entries(GRANT_FIELDS).find(([name, valid]) => !Object.hasOwn(value, name) || !valid(value[name]));
  if (wrong) return { ok: false, field: wrong[0] };
  const unknown = Object.keys(value).find(name => name !== 'agent' && !(name === 'scheduleBinding' && value.schemaVersion === 3 && validScheduleBinding(value[name])) && !(name === 'admission' && value.schemaVersion === 3 && require('./admission.cjs').validateAdmission(value[name]).ok) && !Object.hasOwn(GRANT_FIELDS, name) && !OPTIONAL_FIELDS[name]?.(value[name]));
  if (unknown !== undefined) return { ok: false, field: unknown };
  if (value.schemaVersion === 3 && (!require('./admission.cjs').validateAdmission(value.admission).ok || value.admission.session !== value.session || value.admission.reviewId !== value.id || value.admission.requestId !== value.requestId)) return { ok: false, field: 'admission' };
  if (value.scheduleBinding && (value.scheduleBinding.runId !== value.admission.runId || value.scheduleBinding.solutionDigest !== value.admission.solutionDigest)) return { ok: false, field: 'scheduleBinding' };
  if (value.hostOperations && value.schemaVersion !== 3) return { ok: false, field: 'hostOperations' };
  if (value.revoked && value.phase !== 'DRAINING') return { ok: false, field: 'revoked' };
  if (!agentFits(value)) return { ok: false, field: 'agent' };
  return { ok: true, grant: value };
}
module.exports = { decide, compose, validateGrant, validScheduleBinding };
