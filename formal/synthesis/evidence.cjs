'use strict';
// Laboratorio diagnostico: non produce né accetta autorizzazioni host.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const FIELDS = Object.freeze(['source', 'test', 'build', 'specification', 'obligation', 'solution', 'policy', 'toolchain', 'limits', 'dependencies']);
const STATES = Object.freeze(['rechecked-proof', 'solver-result', 'bounded-check', 'test', 'refuted', 'inconclusive']);
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
function relativeFile(root, rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).some(part => part === '..' || part === '' || part === '.')) throw Error('percorso non valido');
  const base = fs.realpathSync(root), file = fs.realpathSync(path.join(base, rel)), inside = path.relative(base, file);
  if (!inside || inside.startsWith('..' + path.sep) || inside === '..' || path.isAbsolute(inside) || !fs.statSync(file).isFile()) throw Error('fuori area');
  return file;
}
function snapshot(root, files) {
  if (!files || Object.keys(files).sort().join() !== [...FIELDS].sort().join()) throw Error('input incompleti');
  return Object.fromEntries(FIELDS.map(key => [key, sha(fs.readFileSync(relativeFile(root, files[key])))]));
}
function create({ root, files, artifactRoot, artifact, state, property, verifier }) {
  if (!STATES.includes(state) || typeof property !== 'string' || !property || typeof verifier !== 'string' || !verifier) throw Error('metadati non validi');
  return { schemaVersion: 1, property, state, verifier, references: snapshot(root, files), artifact, artifactHash: sha(fs.readFileSync(relativeFile(artifactRoot, artifact))) };
}
// I percorsi correnti provengono dal chiamante, non dal report riutilizzato.
function compare(evidence, { root, files, artifactRoot }) {
  try {
    if (!evidence || evidence.schemaVersion !== 1 || !STATES.includes(evidence.state) || typeof evidence.property !== 'string' || !evidence.property || typeof evidence.verifier !== 'string' || !evidence.verifier) return false;
    const now = snapshot(root, files);
    return FIELDS.every(key => /^[a-f0-9]{64}$/.test(evidence.references[key]) && evidence.references[key] === now[key]) && sha(fs.readFileSync(relativeFile(artifactRoot, evidence.artifact))) === evidence.artifactHash;
  } catch { return false; }
}
// Nessun binding host attestato esiste ancora; la corrispondenza di hash non è prova.
function authoritativeCheck() { return { allowed: false, code: 'FV_EVIDENCE_HOST_UNAVAILABLE' }; }
module.exports = { FIELDS, STATES, create, compare, authoritativeCheck };

// Protocollo sperimentale, sola lettura: l'inventario non proviene dal richiedente.
// La posizione e i percorsi interni sono decisi da un contratto amministrativo.
const HOST_DIR = '/etc/caronte/formal/evidence';
function inspectHostEvidence() {
  const { trustedHostPath } = require('../../.claude/routing/formal/effects.cjs');
  const contractFile = path.join(HOST_DIR, 'contract.json');
  const protectedPaths = [__filename, require.resolve('./boolean-proof.cjs'), require.resolve('./b01-evidence.cjs'), require.resolve('./spec.cjs'), require.resolve('../../.claude/routing/formal/z3.cjs'), require.resolve('../../tools/formal-tools/formal-tools.cjs'), require.resolve('../../tools/formal-tools/zip.cjs'), require.resolve('../../.claude/routing/formal/effects.cjs'), require.resolve('../../.claude/routing/formal/config.cjs'), HOST_DIR, contractFile];
  if (!protectedPaths.every(trustedHostPath)) return { allowed: false, code: 'FV_EVIDENCE_HOST_UNAVAILABLE' };
  try {
    const c = JSON.parse(fs.readFileSync(contractFile, 'utf8'));
    if (!c || c.schemaVersion !== 1 || typeof c.inputRoot !== 'string' || !path.isAbsolute(c.inputRoot) || typeof c.report !== 'string') throw Error('contract');
    const reportFile = relativeFile(HOST_DIR, c.report);
    if (!trustedHostPath(path.join(HOST_DIR, c.report)) || !trustedHostPath(reportFile)) throw Error('report');
    const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    const artifactFile = relativeFile(HOST_DIR, report.artifact);
    if (!trustedHostPath(path.join(HOST_DIR, report.artifact)) || !trustedHostPath(artifactFile)) throw Error('artifact');
    if (!compare(report, { root: c.inputRoot, files: c.files, artifactRoot: HOST_DIR })) return { allowed: false, code: 'FV_EVIDENCE_STALE' };
    if (report.state === 'solver-result' && report.verifier === 'b01-z3-v1' && report.property === 'B01.threshold') {
      const toolsRoot = '/etc/caronte/formal/tools';
      const manifestFile = path.join(toolsRoot, 'manifest.json');
      if (!trustedHostPath(toolsRoot) || !trustedHostPath(manifestFile)) throw Error('toolchain non protetta');
      const { locateZ3 } = require('../../.claude/routing/formal/z3.cjs');
      const z = locateZ3({ root: toolsRoot });
      const inside = z.file && path.relative(toolsRoot, z.file);
      if (!inside || inside.startsWith('..' + path.sep) || path.isAbsolute(inside) || !trustedHostPath(z.file)) throw Error('solver non protetto');
      if (sha(fs.readFileSync(manifestFile)) !== report.references.toolchain || report.references.source !== report.artifactHash) return { allowed: false, code: 'FV_EVIDENCE_STALE' };
      const specBytes = fs.readFileSync(relativeFile(c.inputRoot, c.files.specification), 'utf8');
      const candidateBytes = fs.readFileSync(artifactFile, 'utf8');
      if (sha(Buffer.from(candidateBytes)) !== report.artifactHash) return { allowed: false, code: 'FV_EVIDENCE_STALE' };
      const outcome = require('./b01-evidence.cjs').recheck(specBytes, candidateBytes, report.property, z.file);
      if (!compare(report, { root: c.inputRoot, files: c.files, artifactRoot: HOST_DIR }) || sha(fs.readFileSync(manifestFile)) !== report.references.toolchain || sha(fs.readFileSync(z.file)) !== z.sha256) return { allowed: false, code: 'FV_EVIDENCE_STALE' };
      let code = 'FV_EVIDENCE_INCONCLUSIVE';
      if (outcome.status === 'verified') code = 'FV_EVIDENCE_Z3_DIAGNOSTIC';
      else if (outcome.status === 'refuted') code = 'FV_EVIDENCE_REFUTED';
      return { allowed: false, code };
    }
    // Only the fixed, bounded Boolean checker is supported here. No host report
    // or caller can select executable code, a command, or an arbitrary verifier.
    if (report.state !== 'rechecked-proof' || report.verifier !== 'boolean-exhaustive-v1') return { allowed: false, code: 'FV_EVIDENCE_NOT_RECHECKED' };
    const bytes = fs.readFileSync(artifactFile);
    if (bytes.length > 262144 || sha(bytes) !== report.artifactHash) return { allowed: false, code: 'FV_EVIDENCE_STALE' };
    const { parseStrictJson } = require('../../.claude/routing/formal/config.cjs');
    const parsed = parseStrictJson(bytes.toString('utf8'), { maxBytes: 262144, maxDepth: 70 });
    if (!parsed.ok) throw Error('query non valida');
    const result = require('./boolean-proof.cjs').recheckBooleanProof(parsed.value);
    if (!result.valid) return { allowed: false, code: 'FV_EVIDENCE_REFUTED' };
    if (!compare(report, { root: c.inputRoot, files: c.files, artifactRoot: HOST_DIR })) return { allowed: false, code: 'FV_EVIDENCE_STALE' };
    // Diagnostic outcome only; formula-to-spec binding and atomic use are absent.
    return { allowed: false, code: 'FV_EVIDENCE_RECHECKED_DIAGNOSTIC', assignments: result.assignments };
  } catch { return { allowed: false, code: 'FV_EVIDENCE_INVALID' }; }
}
module.exports.inspectHostEvidence = inspectHostEvidence;
