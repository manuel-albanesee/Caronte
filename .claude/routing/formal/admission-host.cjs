'use strict';
// Called by the host registrar as an unprivileged user, with an authenticated
// request supplied by the administrator. It never writes the authority store.
try {
  const fs = require('node:fs');
  const args = JSON.parse(fs.readFileSync(0, 'utf8'));
  const result = require('../delivery.cjs').buildHostAdmission(args.root, args.reviewId, args.event, args.manifest, args.stageId);
  process.stdout.write(JSON.stringify(result));
} catch {
  process.stderr.write('Costruzione host non riuscita.\n');
  process.exitCode = 1;
}
