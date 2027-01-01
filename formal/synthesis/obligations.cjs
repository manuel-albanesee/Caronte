'use strict';
// Il chiamante fornisce un modello esplicito: nessun testo o snapshot incompleto è eseguibile.
const { parseSpec } = require('./spec.cjs');
const { locateZ3, runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const MAX = '9007199254740991';
const and = xs => xs.length ? `(and ${xs.join(' ')})` : 'true';
function validate(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.inputs) || !Array.isArray(m.state) || !Array.isArray(m.outputs) || !m.outputs.length || !Array.isArray(m.guards) || !m.guards.length || !m.domain || !m.initial || !m.admission || !m.rejection || !m.relation || typeof m.unique !== 'boolean') throw Object.assign(Error('Modello incompleto: richiesti input, stato, output, dominio, iniziale, guardie, ammissione, rifiuto, relazione e unicità.'), { code: 'FV_OBLIGATIONS_INCOMPLETE' });
  if (m.guards.some(g => !g || typeof g.name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(g.name) || !g.expr) || new Set(m.guards.map(g => g.name)).size !== m.guards.length) throw Error('Guardie non valide');
  const check = (decl, clauses) => parseSpec(JSON.stringify({schemaVersion:1, inputs:decl, initialState:[], operations:[], postconditions:clauses, frame:[], termination:{op:'nat',value:0}}));
  check([...m.inputs,...m.state], [m.domain,m.initial,m.admission,m.rejection,...m.guards.map(g=>g.expr)]);
  check([...m.inputs,...m.state,...m.outputs], [m.relation]);
}
function expr(e, rename = {}) {
  if (e.op === 'var') return rename[e.name] || `|${e.name}|`;
  if (e.op === 'nat') return String(e.value);
  if (e.op === 'bool') return String(e.value);
  return `(${({add:'+',lt:'<',le:'<=',eq:'=',and:'and',implies:'=>'})[e.op]} ${expr(e.left,rename)} ${expr(e.right,rename)})`;
}
const sort = d => d.type === 'nat' ? 'Int' : 'Bool';
const bounds = (d,n=`|${d.name}|`) => d.type === 'nat' ? [`(<= 0 ${n})`,`(<= ${n} ${MAX})`] : [];
function checkModel(m, options = {}) {
  validate(m);
  const z = locateZ3();
  const vars = [...m.inputs,...m.state];
  const decl = vars.map(d=>`(declare-const |${d.name}| ${sort(d)})`).join('\n');
  const outputDecl = m.outputs.map(d=>`(declare-const |${d.name}| ${sort(d)})`).join('\n');
  const base = and([...vars.flatMap(d=>bounds(d)),expr(m.domain),expr(m.initial)]);
  const outBounds = m.outputs.flatMap(d=>bounds(d));
  const query = (formula, extra='', tactic='(check-sat)', witnessVars=vars.map(d => `|${d.name}|`)) => {
    if (!z.file) return {status:'inconclusive', reason:z.code || 'solver missing'};
    const r = runZ3(z.file, `${decl}\n${extra}\n(assert ${formula})\n${tactic}\n`, options.timeoutMs || 5000);
    const s = (r.stdout || '').trim();
    if (r.error || r.status !== 0 || !/^(sat|unsat|unknown)$/.test(s)) return {status:'inconclusive',reason:'solver error or timeout'};
    if (s === 'sat' && witnessVars.length) {
      const witness = runZ3(z.file, `${decl}\n${extra}\n(assert ${formula})\n${tactic}\n(get-value (${witnessVars.join(' ')}))\n`, options.timeoutMs || 5000);
      if (!witness.error && witness.status === 0 && witness.stdout.startsWith('sat\n')) return {status:'sat', witness:witness.stdout.slice(4).trim()};
      return {status:'inconclusive',reason:'witness unavailable'};
    }
    return {status:s === 'unknown' ? 'inconclusive' : s};
  };
  const domain = query(base);
  const guards = m.guards.map(g=>({name:g.name,...query(and([base,expr(g.expr)]))}));
  const admission = query(and([base,expr(m.admission)]));
  const rejection = query(and([base,expr(m.rejection)]));
  const quantified = m.outputs.map(d=>`(|${d.name}| ${sort(d)})`).join(' ');
  const relation = and([...outBounds,expr(m.relation)]);
  const totality = query(and([base,expr(m.admission),`(not (exists (${quantified}) ${relation}))`]),'', '(check-sat-using (then qe smt))');
  const renamed = Object.fromEntries(m.outputs.map((d,i)=>[d.name,`__out${i}`]));
  const secondDecl = m.outputs.map(d=>`(declare-const ${renamed[d.name]} ${sort(d)})`).join('\n');
  const different = `(or ${m.outputs.map(d=>`(distinct |${d.name}| ${renamed[d.name]})`).join(' ')})`;
  const uniqueness = m.unique ? query(and([base,expr(m.admission),relation,...m.outputs.flatMap(d=>bounds(d,renamed[d.name])),expr(m.relation,renamed),different]),`${outputDecl}\n${secondDecl}`, '(check-sat)', [...vars.map(d=>`|${d.name}|`), ...m.outputs.flatMap(d=>[`|${d.name}|`,renamed[d.name]])]) : {status:'not-required'};
  const diagnostics = [];
  if (domain.status === 'unsat') diagnostics.push('DOMAIN_EMPTY');
  if (admission.status === 'unsat') diagnostics.push('ADMISSION_UNREACHABLE');
  if (rejection.status === 'unsat') diagnostics.push('REJECTION_UNREACHABLE');
  for (const g of guards) if (g.status === 'unsat') diagnostics.push(`GUARD_UNREACHABLE:${g.name}`);
  if (totality.status === 'sat') diagnostics.push('OUTPUT_MISSING');
  if (uniqueness.status === 'sat') diagnostics.push('OUTPUT_NON_UNIQUE');
  const pass = domain.status === 'sat' && guards.every(g=>g.status === 'sat') && admission.status === 'sat' && rejection.status === 'sat' && totality.status === 'unsat' && ['unsat','not-required'].includes(uniqueness.status);
  return {domain,guards,admission,rejection,totality,uniqueness,diagnostics,pass};
}
module.exports = { checkModel };
