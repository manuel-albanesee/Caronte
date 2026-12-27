// Hook nativi TaskCreated e TaskCompleted: un task per fase ICM, completato solo con ricevuta valida.
// Marcatore: [ICM:<percorso run.json>/<id fase>] nel titolo o nella descrizione del task.
// Exit 2 + motivo su stderr blocca; ogni errore interno di lettura consente (fail-open).
const fs = require('node:fs');
const { loadRun, valid } = require('../routing/icm.cjs');

const marker = /\[ICM:([^\]\r\n]+)\/([a-zA-Z0-9_-]+)\]/;
function parseMarker(event) {
  for (const key of ['task_subject', 'task_description']) {
    const m = typeof event[key] === 'string' && event[key].match(marker);
    if (m) return { manifest: m[1].trim(), stageId: m[2] };
  }
  return null;
}
// Creazione di un task: il run e la fase devono esistere. Altri errori di lettura non bloccano (fail-open).
const hasStage = (run, id) => run.data.stages.some(s => s.id === id);
function createdProblem({ manifest, stageId }, root) {
  try {
    return hasStage(loadRun(root, manifest), stageId) ? null : `ICM: la fase ${stageId} non esiste nel run ${manifest}.`;
  } catch (error) { return /File necessario assente/.test(error.message) ? `ICM: il run ${manifest} non esiste.` : null; }
}
// Completamento: la fase deve avere una ricevuta valida. Run illeggibile o fase sconosciuta non bloccano.
function completedProblem({ manifest, stageId }, root, warn) {
  let run;
  try { run = loadRun(root, manifest); } catch { return null; }
  if (!hasStage(run, stageId)) return null;
  const result = valid(run, stageId);
  if (result.legacy) warn(`ICM: la fase ${stageId} ha una ricevuta v1 (solo osservazione); ripeti il check.`);
  return result.ok ? null : `ICM: la fase ${stageId} non ha una ricevuta valida (${result.reason}). Esegui il check ICM prima di completare il task.`;
}
const EVENTS = { TaskCreated: createdProblem, TaskCompleted: completedProblem };
// Restituisce null se consentito, altrimenti il motivo del blocco. warn riceve gli avvisi che non bloccano.
function evaluate(event, root, warn = () => {}) {
  const mark = parseMarker(event), problem = Object.hasOwn(EVENTS, event.hook_event_name ?? '') ? EVENTS[event.hook_event_name] : null;
  return mark && problem ? problem(mark, root, warn) : null;
}
function main() {
  let reason = null;
  try {
    const event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^﻿/, ''));
    reason = evaluate(event, process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd(), text => process.stderr.write(text + '\n'));
  } catch { return; }
  if (reason) { process.stderr.write(reason + '\n'); process.exitCode = 2; }
}
if (require.main === module) main();
module.exports = { parseMarker, evaluate };
