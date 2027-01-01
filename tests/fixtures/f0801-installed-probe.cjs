'use strict';
const fs = require('node:fs');
const { digestOf } = require('./.claude/routing/formal/config.cjs');
const { generateReservation } = require('./formal/synthesis/reservation.cjs');
const { checkArtifact } = require('./formal/synthesis/translation.cjs');
const spec = { kind:'reservation-v1', target:{op:'le',left:['consumed','quota','reserved'],right:['limit']} };
const args = { specification:spec, approvedDigest:digestOf(spec) };
const missing = { z3:{code:'FV_Z3_MISSING'} };
const generated = generateReservation(args, process.argv[2] === 'degraded' ? missing : {});
let checked, mutant;
if (process.argv[2] === 'degraded') {
  checked = checkArtifact('guard.cjs', missing);
} else {
  if (generated.status !== 'found') throw Error(JSON.stringify(generated));
  // Il serializer del fixture traduce solo l'unica forma attesa, non è un compilatore generale.
  if (JSON.stringify(generated.candidate) !== JSON.stringify(spec.target)) throw Error('candidate inatteso');
  const source = 'module.exports = (consumed, reserved, quota, limit) => consumed + reserved + quota <= limit;\n';
  fs.writeFileSync('guard.cjs', source);
  checked = checkArtifact('guard.cjs');
  fs.writeFileSync('guard.cjs', source.replace('<=', '<'));
  mutant = checkArtifact('guard.cjs');
  fs.writeFileSync('guard.cjs', source);
}
const root = process.cwd() + require('node:path').sep;
console.log(JSON.stringify({generated, checked, mutant, local:Object.keys(require.cache).every(file=>file.startsWith(root))}));
