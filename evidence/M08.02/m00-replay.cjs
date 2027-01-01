'use strict';
// Misura locale: 20 invocazioni per categoria, Z3 reale, fixture temporanea.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const child = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-gate-misura-'));
let solves = 0, writes = 0;
const originalSpawn = child.spawnSync, originalWrite = fs.writeFileSync, originalRename = fs.renameSync;
child.spawnSync = function (file, ...args) { if (path.basename(String(file)) === 'z3') solves++; return originalSpawn.call(this, file, ...args); };
fs.writeFileSync = function (file, ...args) { if (typeof file === 'string' && file.includes('.state-misura')) writes++; return originalWrite.call(this, file, ...args); };
fs.renameSync = function (from, to, ...args) { if (String(to).includes('.state-misura')) writes++; return originalRename.call(this, from, to, ...args); };
const { loadRun, gate, check } = require('../../.claude/routing/icm.cjs');
try {
  fs.writeFileSync(path.join(root, 'contract.md'), 'contract\n');
  fs.writeFileSync(path.join(root, 'output.txt'), 'output\n');
  fs.writeFileSync(path.join(root, 'run.json'), JSON.stringify({ version: 1, runId: 'misura', stages: [{ id: 'a', contract: 'contract.md', inputs: [], outputs: ['output.txt'], dependsOn: [], verify: { command: process.execPath, args: ['-v'] } }] }));
  const run = loadRun(root, 'run.json');
  function measure(fn) {
    const times = []; let nsolve = 0, nwrites = 0;
    for (let i = 0; i < 33; i++) { const s = solves, w = writes, t = process.hrtime.bigint(); fn(); const elapsed = Number(process.hrtime.bigint() - t) / 1e6; if (i >= 3) { times.push(elapsed); nsolve += solves - s; nwrites += writes - w; } }
    times.sort((a, b) => a - b);
    return { n: times.length, solve: nsolve, stateWriteCalls: nwrites, p50Ms: times[14], p95Ms: times[28] };
  }
  console.log(JSON.stringify({ gate: measure(() => gate(run, 'a')), check: measure(() => check(run, 'a')), notes: 'stateWriteCalls counts writeFileSync and renameSync calls in state directory, including temporary files; sequential warm-state sample' }, null, 2));
} finally { fs.rmSync(root, { recursive: true, force: true }); }
