'use strict';
// Riconosce esclusivamente una forma serializzata nota; non esegue il testo.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { checkReservation } = require('./reservation-check.cjs');
const hash = text => createHash('sha256').update(text).digest('hex');
function checkArtifact(file, options = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const match = /^module\.exports = \(consumed, reserved, quota, limit\) => consumed \+ reserved \+ quota (<|<=) limit;\n$/.exec(source);
  if (!match) return { status: 'unsupported', sourceDigest: hash(source) };
  const verdict = checkReservation({ op: match[1] === '<' ? 'lt' : 'le' }, options);
  return { ...verdict, sourceDigest: hash(source) };
}
function isCurrent(file, report) { return hash(fs.readFileSync(file, 'utf8')) === report.sourceDigest; }
module.exports = { checkArtifact, isCurrent };
