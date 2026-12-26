'use strict';
// Pool con limite: esegue i task con al più `limit` promesse in corso.

async function runPool(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }
  const n = Math.max(1, Math.min(limit, tasks.length));
  await Promise.all(Array.from({ length: n }, worker));
  return results;
}

// CPU disponibili meno una, minimo 1.
function defaultLimit(os) {
  const n = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
  return Math.max(1, n - 1);
}

module.exports = { runPool, defaultLimit };
