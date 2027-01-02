'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const snapshot = '.icm/caronte-m00s/02_effetti/output/snapshot';
const files = ['.claude/routing/formal/effects.cjs', '.claude/routing/delivery.cjs', '.claude/hooks/validate-agent-brief.cjs', 'tests/formal-effects.test.cjs', 'tests/formal-hook-boundary.test.cjs'];
for (const file of files) if (!fs.readFileSync(file).equals(fs.readFileSync(path.join(snapshot, path.basename(file))))) throw Error('Snapshot non corrisponde: ' + file);
const r = spawnSync(process.execPath, ['--test', ...files.filter(f => f.startsWith('tests/'))], { stdio: 'inherit' });
process.exitCode = r.status ?? 1;
