'use strict';
// Alla verifica iniziale gli snapshot devono corrispondere al codice provato.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const snapshot = '.icm/caronte-m00s/01_policy/output/snapshot';
const files = ['.claude/routing/formal/config.cjs', '.claude/routing/formal/doctor.cjs', 'tests/formal-config-v2.test.cjs', 'tests/formal-config.test.cjs', 'tests/formal-doctor.test.cjs'];
for (const file of files) {
  if (!fs.readFileSync(file).equals(fs.readFileSync(path.join(snapshot, path.basename(file))))) throw Error('Snapshot non corrisponde: ' + file);
}
const result = spawnSync(process.execPath, ['--test', ...files.filter(f => f.startsWith('tests/'))], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
