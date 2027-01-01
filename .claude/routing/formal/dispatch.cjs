'use strict';
// Le precedenze di risorsa derivano dal testimone ricontrollato, non dal tempo trascorso.
const { makeSchedule } = require('./schedule.cjs');
function dispatchGraph(input) {
  const solution = makeSchedule(input), { tasks } = input.effectivePlan;
  const slots = Object.fromEntries(tasks.map(task => [task.taskId, {
    start: input.witness[task.taskId].start,
    end: input.witness[task.taskId].start + task.duration,
    profile: input.witness[task.taskId].profile,
  }]));
  const resource = Object.fromEntries(tasks.map(task => [task.taskId, []]));
  for (let i = 0; i < tasks.length; i++) for (let j = i + 1; j < tasks.length; j++) {
    const a = tasks[i], b = tasks[j];
    const clash = (a.access === 'write' && b.access === 'write' && a.worktreeId === b.worktreeId) ||
      (a.reservation !== undefined && a.reservation === b.reservation);
    if (!clash) continue;
    const before = slots[a.taskId].end <= slots[b.taskId].start ? a : b;
    const after = before === a ? b : a;
    resource[after.taskId].push(before.taskId);
  }
  return { solutionDigest: solution.digest, slots, resource };
}
function readiness(input, taskId, { passed, released }) {
  const graph = dispatchGraph(input), task = input.effectivePlan.tasks.find(item => item.taskId === taskId);
  if (!task) return { code: 'FV_DISPATCH_UNKNOWN', taskId };
  const semantic = task.dependsOn.filter(id => !passed(id));
  const resource = graph.resource[taskId].filter(id => !released(id));
  return semantic.length || resource.length
    ? { code: 'FV_DISPATCH_WAIT', taskId, semantic, resource }
    : { code: 'FV_DISPATCH_READY', taskId, slot: graph.slots[taskId], solutionDigest: graph.solutionDigest };
}
module.exports = { dispatchGraph, readiness };
