'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const STATES = Object.freeze(['rechecked-proof', 'solver-result', 'bounded-check', 'test', 'refuted', 'inconclusive']);
const FIELDS = Object.freeze(['source', 'build', 'specification', 'obligation', 'solution', 'policy', 'toolchain', 'limits', 'dependencies']);
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
function evidenceFile(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)) throw Error('Percorso evidenza non valido');
  const base = fs.realpathSync(root), file = fs.realpathSync(path.resolve(base, relative)), rel = path.relative(base, file);
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) || !fs.statSync(file).isFile()) throw Error('Evidenza fuori area');
  return file;
}
function createEvidence({ property, state, verifier, references, artifactRoot, artifact }) {
  if (typeof property !== 'string' || !property || !STATES.includes(state) || typeof verifier !== 'string' || !verifier) throw Error('Metadati evidenza non validi');
  if (!references || Object.keys(references).sort().join() !== [...FIELDS].sort().join() || FIELDS.some(k => !/^[a-f0-9]{64}$/.test(references[k]))) throw Error('Riferimenti evidenza non validi');
  return { schemaVersion: 1, property, state, verifier, references: { ...references }, artifact, artifactHash: sha(fs.readFileSync(evidenceFile(artifactRoot, artifact))) };
}
function checkFresh(evidence, current, artifactRoot) {
  try { return evidence.schemaVersion === 1 && STATES.includes(evidence.state) && FIELDS.every(k => evidence.references[k] === current[k]) && sha(fs.readFileSync(evidenceFile(artifactRoot, evidence.artifact))) === evidence.artifactHash; }
  catch { return false; }
}
module.exports = { STATES, FIELDS, createEvidence, checkFresh };
