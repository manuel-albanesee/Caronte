'use strict';
// Propositional fragment: no raw SMT from callers.
const { locateZ3, runZ3 } = require('../formal/z3.cjs');
const ID = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
function smt(e, vars, depth = 0) {
  if (depth > 32 || !e || typeof e !== 'object' || Array.isArray(e)) throw Error('Formula non valida');
  if (e.op === 'var' && Object.keys(e).sort().join(',') === 'name,op' && typeof e.name === 'string' && ID.test(e.name)) { vars.add(e.name); return 'v_' + e.name; }
  if (e.op === 'not' && Object.keys(e).sort().join(',') === 'arg,op') return `(not ${smt(e.arg, vars, depth + 1)})`;
  if (['and', 'or', 'implies'].includes(e.op) && Object.keys(e).sort().join(',') === 'left,op,right') return `(${e.op === 'implies' ? '=>' : e.op} ${smt(e.left, vars, depth + 1)} ${smt(e.right, vars, depth + 1)})`;
  throw Error('Formula non valida');
}
function verifyRefinement({ parent, children, requiredIds, assumptions }, { z3 = locateZ3(), timeoutMs = 3000 } = {}) {
  if (!Array.isArray(children) || !Array.isArray(requiredIds) || !children.length || new Set(requiredIds).size !== requiredIds.length) throw Error('Figli non validi');
  const ids = children.map(c => c.id);
  if (ids.length !== requiredIds.length || new Set(ids).size !== ids.length || requiredIds.some(id => !ids.includes(id))) return { ok: false, code: 'FV_COVERAGE' };
  const vars = new Set(), pre = smt(assumptions, vars), goal = smt(parent, vars);
  const formulas = children.map(c => ({ pre: smt(c.precondition, vars), post: smt(c.conclusion, vars) }));
  if (z3.code || !z3.file) return { ok: false, code: z3.code || 'FV_Z3_MISSING' };
  const declarations = [...vars].sort().map(v => `(declare-const v_${v} Bool)`).join('\n');
  const ask = assertions => {
    const result = runZ3(z3.file, `${declarations}\n${assertions.map(x => `(assert ${x})`).join('\n')}\n(check-sat)\n`, timeoutMs);
    if (result.error || result.signal || result.status !== 0 || !['sat', 'unsat'].includes(result.stdout.trim())) return 'unknown';
    return result.stdout.trim();
  };
  const preconditions = [pre, ...formulas.map(f => f.pre)];
  const compatible = ask(preconditions);
  if (compatible !== 'sat') return { ok: false, code: compatible === 'unsat' ? 'FV_PRECONDITIONS' : 'FV_INCONCLUSIVE' };
  const feasible = ask([...preconditions, ...formulas.map(f => f.post)]);
  if (feasible !== 'sat') return { ok: false, code: feasible === 'unsat' ? 'FV_INCONSISTENT' : 'FV_INCONCLUSIVE' };
  const proof = ask([...preconditions, ...formulas.map(f => f.post), `(not ${goal})`]);
  return proof === 'unsat' ? { ok: true } : { ok: false, code: proof === 'sat' ? 'FV_COVERAGE' : 'FV_INCONCLUSIVE' };
}
module.exports = { verifyRefinement };
