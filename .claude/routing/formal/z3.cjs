'use strict';
// Processo Z3: solo il programma registrato da formal-tools, con impronta ricontrollata, senza shell e con limiti fissi.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const TOOLS = path.join(__dirname, '..', '..', '..', 'tools', 'formal-tools', 'formal-tools.cjs');
const MEMORY_MB = 256;
const GRACE_MS = 500;
const MAX_OUTPUT = 1024 * 1024;

function locateZ3(places) {
  if (!fs.existsSync(TOOLS)) return { code: 'FV_Z3_MISSING' };
  return require(TOOLS).resolveZ3(places);
}
// Ambiente vuoto; su Windows le librerie di sistema pretendono SystemRoot.
const emptyEnv = env => (env.SystemRoot ? { SystemRoot: env.SystemRoot } : {});
function runZ3(file, text, timeoutMs, spawn = spawnSync) {
  return spawn(file, ['-smt2', '-in', '-T:' + Math.ceil(timeoutMs / 1000), 'memory_max_size=' + MEMORY_MB], {
    shell: false, windowsHide: true, cwd: path.dirname(file), env: emptyEnv(process.env), input: text, encoding: 'utf8',
    timeout: timeoutMs + GRACE_MS, killSignal: 'SIGKILL', maxBuffer: MAX_OUTPUT,
  });
}
module.exports = { locateZ3, runZ3 };
