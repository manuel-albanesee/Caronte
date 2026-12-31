'use strict';
// Funzione diagnostica pura: NON è un broker, non autentica UID, registro,
// evento hook o percorso. Un futuro servizio host deve ottenere peerUid dal
// kernel e assignments da una sorgente amministrativa protetta, mai dal JSON
// del worker. Nessuna chiamata a questa funzione concede operazioni.
const { validateGrant } = require('./contracts.cjs');
const { digestOf } = require('./config.cjs');
const keys = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join(',') === names.split(',').sort().join(',');
const id = value => typeof value === 'string' && /^[\w:.-]{1,128}$/.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const uid = value => Number.isSafeInteger(value) && value > 0;
const file = value => typeof value === 'string' && value.length <= 1024 && value.length > 0 &&
  !/[\\\x00-\x1f]/.test(value) && !value.startsWith('/') &&
  value.split('/').every(part => part && part !== '.' && part !== '..') &&
  !/^\.git(?:\/|$)/i.test(value) && !/^\.claude\/(?:routing|hooks)(?:\/|$)/i.test(value);
const assignmentKeys = 'workerUid,orchestratorUid,grantId,generation,agent,admissionDigest,files';
function validAssignment(value) {
  return keys(value, assignmentKeys) && uid(value.workerUid) && uid(value.orchestratorUid) &&
    value.workerUid !== value.orchestratorUid && id(value.grantId) && id(value.agent) &&
    typeof value.generation === 'string' && /^[1-9][0-9]*$/.test(value.generation) && hash(value.admissionDigest) &&
    Array.isArray(value.files) && value.files.length > 0 && value.files.length <= 256 &&
    value.files.every(file) && new Set(value.files).size === value.files.length;
}
function inspectIntent(peerUid, assignments, grant, intent) {
  const deny = code => ({ ok: false, code });
  if (!uid(peerUid) || !Array.isArray(assignments) || !assignments.length || !assignments.every(validAssignment)) return deny('FV_MEDIATION_PRINCIPAL');
  if (new Set(assignments.map(item => item.workerUid)).size !== assignments.length ||
      new Set(assignments.map(item => item.grantId + ':' + item.generation)).size !== assignments.length) return deny('FV_MEDIATION_AMBIGUOUS');
  const assignment = assignments.find(item => item.workerUid === peerUid);
  if (!assignment) return deny('FV_MEDIATION_PRINCIPAL');
  if (!validateGrant(grant).ok || grant.schemaVersion !== 3 || grant.phase !== 'BOUND' || grant.revoked ||
      grant.id !== assignment.grantId || grant.generation !== assignment.generation || grant.agent !== assignment.agent ||
      digestOf(grant.admission) !== assignment.admissionDigest) return deny('FV_MEDIATION_GRANT');
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) return deny('FV_MEDIATION_INTENT');
  const begin = intent.action === 'begin', complete = intent.action === 'complete';
  if ((!begin && !complete) || !keys(intent, begin ? 'action,grantId,generation,revision,operationId,tool,path' : 'action,grantId,generation,revision,operationId') ||
      !id(intent.operationId) || intent.grantId !== grant.id || intent.generation !== grant.generation || intent.revision !== grant.revision)
    return deny('FV_MEDIATION_INTENT');
  if (begin) {
    if (!['Edit', 'Write'].includes(intent.tool) || !file(intent.path) || !assignment.files.includes(intent.path)) return deny('FV_MEDIATION_SCOPE');
    if (Object.hasOwn(grant.inFlight ?? {}, intent.operationId)) return deny('FV_MEDIATION_REPLAY');
  } else {
    const operation = grant.inFlight?.[intent.operationId];
    if (!operation || !['Edit', 'Write'].includes(operation.tool) || operation.kind !== 'edit') return deny('FV_MEDIATION_OPERATION');
  }
  return { ok: true, code: 'FV_MEDIATION_CANDIDATE' };
}
module.exports = { inspectIntent };
