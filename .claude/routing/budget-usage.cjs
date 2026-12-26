'use strict';
// Consumo osservato dagli hook verso il registro budget: fine di un worker, risultato di una delega, fine della sessione.
const state = require('./state.cjs');
const budget = require('./formal/budget.cjs');
const { usageSamples } = require('./telemetry.cjs');

const evidenceOf = truncated => (truncated ? 'stimato' : 'misurato');
// La delega aperta dice a quale prenotazione appartiene il worker che l'ha presa.
function requestOfAgent(root, agent) {
  const grant = state.readGrant(state.stateDir(root));
  return grant?.agent === agent ? grant.requestId : null;
}
function subagentStop(root, event) {
  const { samples, truncated } = usageSamples(event.agent_transcript_path, event.session_id);
  const requestId = requestOfAgent(root, event.agent_id);
  return budget.observe(root, event.session_id, (ledger, idOf) => budget.finish(ledger, {
    agent: event.agent_id, id: requestId && idOf(requestId), evidence: evidenceOf(truncated), samples, at: Date.now(),
  }));
}
// Il risultato della delega lega la richiesta al worker anche se non ha mai preso il piano o lavora in background.
function agentResult(root, event) {
  const agent = event.tool_response?.agentId;
  if (!['Agent', 'Task'].includes(event.tool_name) || typeof agent !== 'string' || !event.tool_use_id) return null;
  return budget.observe(root, event.session_id, (ledger, idOf) => budget.attach(ledger, { id: idOf(event.tool_use_id), agent }));
}
// A fine sessione si addebita il coordinatore e si segnano incerte le prenotazioni rimaste senza delega.
function sessionEnd(root, event) {
  const { samples, truncated } = usageSamples(event.transcript_path, event.session_id);
  const { requestId } = state.readGrant(state.stateDir(root)) ?? {};
  const config = budget.configOf(root), at = Date.now();
  return budget.observe(root, event.session_id, (ledger, idOf) => {
    const before = at - config.lockWaitMs - config.drainTimeoutMs;
    const checked = budget.reconcile(ledger, { openIds: requestId ? [idOf(requestId)] : [], before }).ledger;
    return budget.charge(checked, { evidence: evidenceOf(truncated), samples, at });
  }, config);
}
const HANDLERS = { SubagentStop: subagentStop, PostToolUse: agentResult, SessionEnd: sessionEnd };
function settleUsage(root, event) {
  const handler = HANDLERS[event.hook_event_name];
  return handler && event.session_id ? handler(root, event) : null;
}
module.exports = { settleUsage };
