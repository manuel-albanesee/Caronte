'use strict';
// Executed only by the root broker; the builder itself runs as the worker UID.
try {
  const fs = require('node:fs');
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const { root, reviewId, event, manifest, stageId } = input.request;
  const result = require('./admission.cjs').registerAuthority(root, reviewId, event, manifest, stageId, input.workerUid, input.workerGid);
  process.stdout.write(JSON.stringify({ digest: result.digest }));
} catch {
  process.stderr.write('Registrazione non disponibile.\n');
  process.exitCode = 1;
}
