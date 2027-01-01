'use strict';
// Enumerazione esaustiva dei piani piccoli: prova ogni inizio e ogni profilo. Indipendente da plan.cjs, usata solo nei test.
function* assignments(tasks, horizon, chosen = []) {
  if (chosen.length === tasks.length) { yield chosen; return; }
  const task = tasks[chosen.length];
  for (let start = 0; start + task.duration <= horizon; start++) {
    for (const profile of task.allowedProfiles) yield* assignments(tasks, horizon, [...chosen, { task, start, end: start + task.duration, profile }]);
  }
}
const separate = (a, b) => a.end <= b.start || b.end <= a.start;
function respects(slots, { costs, limit, fixedProfiles = {}, orders = [] }) {
  const byId = Object.fromEntries(slots.map(slot => [slot.task.taskId, slot]));
  if (Object.entries(fixedProfiles).some(([id, profile]) => !byId[id] || byId[id].profile !== profile)) return false;
  if (orders.some(([before, after]) => !byId[before] || !byId[after] || byId[before].end > byId[after].start)) return false;
  const endOf = Object.fromEntries(slots.map(slot => [slot.task.taskId, slot.end]));
  for (const slot of slots) {
    if (slot.task.deadline !== undefined && slot.end > slot.task.deadline) return false;
    if (slot.task.dependsOn.some(id => endOf[id] > slot.start)) return false;
    if (costs && costs[slot.profile] === undefined) return false;
    for (const other of slots) {
      if (other === slot || separate(slot, other)) continue;
      const sameTree = slot.task.worktreeId === other.task.worktreeId && slot.task.access === 'write' && other.task.access === 'write';
      const sameResource = slot.task.reservation !== undefined && slot.task.reservation === other.task.reservation;
      if (sameTree || sameResource) return false;
    }
  }
  return !costs || limit === undefined || slots.reduce((sum, slot) => sum + costs[slot.profile], 0) <= limit;
}
// Tutti i testimoni validi del piano, come {taskId: {start, profile}}, e quanti tentativi sono stati fatti.
function enumerate(plan, { costs, budget, fixedProfiles = {}, orders = [] } = {}) {
  const horizon = plan.horizon ?? plan.tasks.reduce((sum, task) => sum + task.duration, 0);
  const limits = [plan.maxCost, budget].filter(value => value !== undefined);
  const limit = limits.length ? Math.min(...limits) : undefined;
  const valid = [], refused = [];
  for (const slots of assignments(plan.tasks, horizon)) {
    const witness = Object.fromEntries(slots.map(({ task, start, profile }) => [task.taskId, { start, profile }]));
    (respects(slots, { costs, limit, fixedProfiles, orders }) ? valid : refused).push(witness);
  }
  return { valid, refused };
}
module.exports = { enumerate };
