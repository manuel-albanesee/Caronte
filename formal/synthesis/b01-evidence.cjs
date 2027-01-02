'use strict';
// Closed B01 arithmetic obligation: accepted iff c+r+q <= limit. This does
// not model suspension, the full program, or behaviors outside this grammar.
const { parseSpec } = require('./spec.cjs');
const { runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const { parseStrictJson } = require('../../.claude/routing/formal/config.cjs');
const v = name => ({op:'var',name}), add = (left,right) => ({op:'add',left,right});
const sum = add(add(v('consumed'),v('reserved')),v('quota'));
const expected = {schemaVersion:1, inputs:['consumed','reserved','quota','limit'].map(name=>({name,type:'nat'})), initialState:[], operations:['reserve'], postconditions:[{op:'le',left:sum,right:v('limit')}], frame:[], termination:{op:'nat',value:0}};
const canonicalB01 = parseSpec(JSON.stringify(expected)).canonical;
function query(specBytes, candidateBytes, obligation) {
 if (obligation !== 'B01.threshold') throw Error('obbligo non supportato');
 const spec = parseSpec(specBytes);
 if (spec.canonical !== canonicalB01) throw Error('specifica B01 non riconosciuta');
 const parsed = parseStrictJson(candidateBytes, {maxBytes:4096,maxDepth:5});
 const c = parsed.value;
 if (!parsed.ok || !c || Object.keys(c).join(',') !== 'op' || !['le','lt'].includes(c.op)) throw Error('candidato non supportato');
 const ast = spec.spec.postconditions[0];
 const expr = e => e.op === 'var' ? `|${e.name}|` : `(${({add:'+',le:'<=',lt:'<'})[e.op]} ${expr(e.left)} ${expr(e.right)})`;
 const candidate = {...ast, op:c.op};
 const decl = spec.spec.inputs.map(d=>`(declare-const |${d.name}| Int)\n(assert (and (<= 0 |${d.name}|) (<= |${d.name}| 9007199254740991)))`).join('\n');
 return `${decl}\n(assert (xor ${expr(ast)} ${expr(candidate)}))\n(check-sat)\n`;
}
function recheck(specBytes, candidateBytes, obligation, solver) {
 const text=query(specBytes,candidateBytes,obligation);
 const result=runZ3(solver,text,3000);
 const answer=(result.stdout||'').trim();
 if (result.error || result.signal || result.status !== 0 || !['sat','unsat'].includes(answer)) return {status:'inconclusive'};
 return {status:answer === 'unsat' ? 'verified' : 'refuted'};
}
module.exports={query,recheck,expected};
