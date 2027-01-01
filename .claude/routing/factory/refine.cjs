'use strict';
// Propositional fragment: no raw SMT from callers.
const { locateZ3, runZ3 } = require('../formal/z3.cjs');
const ID = /^[A-Za-z]\w{0,40}$/;
function smt(e, vars, depth = 0) {
  if (depth > 32 || !e || typeof e !== 'object' || Array.isArray(e)) throw Error('Formula non valida');
  if (e.op === 'var' && Object.keys(e).sort().join(',') === 'name,op' && typeof e.name === 'string' && ID.test(e.name)) { vars.add(e.name); return 'v_' + e.name; }
  if (e.op === 'not' && Object.keys(e).sort().join(',') === 'arg,op') return `(not ${smt(e.arg, vars, depth + 1)})`;
  if (['and', 'or', 'implies'].includes(e.op) && Object.keys(e).sort().join(',') === 'left,op,right') return `(${e.op === 'implies' ? '=>' : e.op} ${smt(e.left, vars, depth + 1)} ${smt(e.right, vars, depth + 1)})`;
  throw Error('Formula non valida');
}
// Counterexample query: shared assumptions and every child claim imply parent.
// A separate precondition entailment check is required before using this query.
function makeImplicationCondition({ parent, children, assumptions }) {
  const vars = new Set();
  const premises = [smt(assumptions, vars), ...children.map(c => smt(c.precondition, vars)), ...children.map(c => smt(c.conclusion, vars))];
  const goal = smt(parent, vars);
  return { variables: [...vars].sort(), premises, negatedConclusion: `(not ${goal})` };
}
function verifyRefinement({ parent, children, requiredIds, assumptions }, { z3 = locateZ3(), timeoutMs = 3000 } = {}) {
  if (!Array.isArray(children) || !Array.isArray(requiredIds) || !children.length || new Set(requiredIds).size !== requiredIds.length) throw Error('Figli non validi');
  const ids = children.map(c => c.id);
  if (ids.length !== requiredIds.length || new Set(ids).size !== ids.length || requiredIds.some(id => !ids.includes(id))) return { ok: false, code: 'FV_COVERAGE' };
  const vars = new Set(), pre = smt(assumptions, vars);
  smt(parent, vars);
  const formulas = children.map(c => ({ pre: smt(c.precondition, vars), post: smt(c.conclusion, vars) }));
  if (z3.code || !z3.file) return { ok: false, code: z3.code || 'FV_Z3_MISSING' };
  const declarations = [...vars].sort().map(v => `(declare-const v_${v} Bool)`).join('\n');
  const ask = assertions => {
    const asserted = assertions.map(x => `(assert ${x})`).join('\n');
    const result = runZ3(z3.file, `${declarations}\n${asserted}\n(check-sat)\n`, timeoutMs);
    if (result.error || result.signal || result.status !== 0 || !['sat', 'unsat'].includes(result.stdout.trim())) return 'unknown';
    return result.stdout.trim();
  };
  const preconditions = [pre, ...formulas.map(f => f.pre)];
  const compatible = ask(preconditions);
  if (compatible !== 'sat') return { ok: false, code: compatible === 'unsat' ? 'FV_PRECONDITIONS' : 'FV_INCONCLUSIVE' };
  // Preconditions must hold throughout the shared domain, not merely overlap it.
  for (const f of formulas) {
    const entailed = ask([pre, `(not ${f.pre})`]);
    if (entailed !== 'unsat') return { ok: false, code: entailed === 'sat' ? 'FV_PRECONDITIONS' : 'FV_INCONCLUSIVE' };
  }
  const feasible = ask([...preconditions, ...formulas.map(f => f.post)]);
  if (feasible !== 'sat') return { ok: false, code: feasible === 'unsat' ? 'FV_INCONSISTENT' : 'FV_INCONCLUSIVE' };
  const condition = makeImplicationCondition({ parent, children, assumptions });
  const proof = ask([...condition.premises, condition.negatedConclusion]);
  return proof === 'unsat' ? { ok: true } : { ok: false, code: proof === 'sat' ? 'FV_COVERAGE' : 'FV_INCONCLUSIVE' };
}
module.exports = { verifyRefinement, makeImplicationCondition };

// Content-addressed descriptors prevent an ID from silently changing its variables.
const { createHash } = require('node:crypto');
function createProperty(name, variables, precondition, conclusion) {
  if (typeof name !== 'string' || !ID.test(name) || !Array.isArray(variables) ||
      variables.some(v => typeof v !== 'string' || !ID.test(v)) || new Set(variables).size !== variables.length) throw Error('Proprietà non valida');
  const sorted = [...variables].sort(), used = new Set();
  const pre = smt(precondition, used), post = smt(conclusion, used);
  if ([...used].some(v => !sorted.includes(v))) throw Error('Variabile non dichiarata');
  const id = 'p_' + createHash('sha256').update(JSON.stringify([name, sorted, pre, post])).digest('hex');
  const freeze = x => { for (const v of Object.values(x)) if (v && typeof v === 'object') freeze(v); return Object.freeze(x); };
  return freeze({ id, name, variables: sorted, precondition: JSON.parse(JSON.stringify(precondition)), conclusion: JSON.parse(JSON.stringify(conclusion)) });
}
function verifyDecomposition({ properties, rules, assignments }, options) {
  if (!Array.isArray(properties) || !Array.isArray(rules)) throw Error('Decomposizione non valida');
  const catalog = new Map();
  for (const p of properties) {
    const expected = createProperty(p.name, p.variables, p.precondition, p.conclusion);
    if (p.id !== expected.id || catalog.has(p.id)) return { ok: false, code: 'FV_PROPERTY_ID' };
    catalog.set(p.id, p);
  }
  const byParent = new Map();
  for (const rule of rules) {
    if (!rule || !['guard', 'transition', 'persistence', 'verification'].includes(rule.kind) ||
        !catalog.has(rule.parentId) || byParent.has(rule.parentId) || !Array.isArray(rule.children) || !rule.children.length ||
        rule.children.some(c => !c || !catalog.has(c.propertyId))) return { ok: false, code: 'FV_RULE' };
    byParent.set(rule.parentId, rule);
  }
  const active = new Set(), done = new Set();
  function cycle(id) {
    if (active.has(id)) return true;
    if (done.has(id)) return false;
    active.add(id);
    const rule = byParent.get(id);
    if (rule && rule.children.some(c => cycle(c.propertyId))) return true;
    active.delete(id); done.add(id); return false;
  }
  if ([...catalog.keys()].some(cycle)) return { ok: false, code: 'FV_CYCLE' };
  // Static assignments do not attest execution.
  if (!Array.isArray(assignments)) return { ok: false, code: 'FV_MISSING_ACTOR' };
  for (const p of properties) {
    const producer = assignments.filter(a => a && a.propertyId === p.id && a.role === 'producer');
    const verifier = assignments.filter(a => a && a.propertyId === p.id && a.role === 'verifier');
    if (producer.length !== 1 || verifier.length !== 1 || !ID.test(producer[0].taskId || '') ||
        !ID.test(verifier[0].taskId || '') || producer[0].taskId === verifier[0].taskId) return { ok: false, code: 'FV_MISSING_ACTOR' };
  }
  if (assignments.some(a => !a || !catalog.has(a.propertyId) || !['producer', 'verifier'].includes(a.role))) return { ok: false, code: 'FV_MISSING_ACTOR' };
  const producers = new Set(assignments.filter(a => a.role === 'producer').map(a => a.taskId));
  if (assignments.some(a => a.role === 'verifier' && producers.has(a.taskId))) return { ok: false, code: 'FV_MISSING_ACTOR' };
  for (const rule of rules) {
    const allowed = new Set(catalog.get(rule.parentId).variables);
    for (const c of rule.children) for (const variable of catalog.get(c.propertyId).variables) allowed.add(variable);
    const parent = catalog.get(rule.parentId);
    const canonical = x => smt(x, new Set());
    if (canonical(rule.assumptions) !== canonical(parent.precondition) || canonical(rule.conclusion) !== canonical(parent.conclusion) ||
        rule.children.some(c => canonical(c.precondition) !== canonical(catalog.get(c.propertyId).precondition) || canonical(c.conclusion) !== canonical(catalog.get(c.propertyId).conclusion))) return { ok: false, code: 'FV_PROPERTY_BINDING' };
    const used = new Set();
    smt(rule.assumptions, used); smt(rule.conclusion, used);
    for (const c of rule.children) { smt(c.precondition, used); smt(c.conclusion, used); }
    if ([...used].some(v => !allowed.has(v))) return { ok: false, code: 'FV_UNDECLARED_VARIABLE' };
    const result = verifyRefinement({ parent: rule.conclusion, assumptions: rule.assumptions,
      children: rule.children.map(c => ({ id: c.propertyId, precondition: c.precondition, conclusion: c.conclusion })),
      requiredIds: rule.requiredIds }, options);
    if (!result.ok) return result;
  }
  return { ok: true };
}
module.exports.createProperty = createProperty;
module.exports.verifyDecomposition = verifyDecomposition;
