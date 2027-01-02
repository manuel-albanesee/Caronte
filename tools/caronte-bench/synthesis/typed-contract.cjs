'use strict';
// Evaluator-owned, fixed contract. This is not a natural-language parser.
const {createHash}=require('node:crypto');
const {locateZ3,runZ3}=require('../../../.claude/routing/formal/z3.cjs');
const REQUIREMENT='Admit active requests exactly when consumed plus reserved plus quota is at most the limit.';
const REQUIREMENT_SHA256='3c2a6950c49402c32403df23e7c3906a060252abf2f0f9d52d5ed005956a82b5';
const CONTRACT=Object.freeze({id:'budget-active-v1',requirementSha256:REQUIREMENT_SHA256});
const NAMES=Object.freeze(['consumed','limit','quota','reserved']);
const OPS=Object.freeze({eq:'=',le:'<=',lt:'<'});
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const term=v=>Array.isArray(v)&&v.length>0&&v.length<=4&&v.every((x,i)=>NAMES.includes(x)&&(!i||v[i-1]<x));
function validCandidate(ast){
 if(!exact(ast,['kind','items'])||ast.kind!=='and'||!Array.isArray(ast.items)||ast.items.length!==2)return false;
 const [active,comparison]=ast.items;
 return exact(active,['kind'])&&active.kind==='active'&&exact(comparison,['kind','op','left','right'])&&comparison.kind==='compare'&&Object.hasOwn(OPS,comparison.op)&&term(comparison.left)&&term(comparison.right);
}
function scriptedCandidate(){return {kind:'and',items:[{kind:'active'},{kind:'compare',op:'le',left:['consumed','quota','reserved'],right:['limit']}]};}
function verify({requirement,contract,candidate,z3=locateZ3()}={}){
 if(!exact(contract,['id','requirementSha256'])||contract.id!==CONTRACT.id||contract.requirementSha256!==REQUIREMENT_SHA256)return {status:'unsupported-contract'};
 if(typeof requirement!=='string'||requirement!==REQUIREMENT||createHash('sha256').update(requirement,'utf8').digest('hex')!==REQUIREMENT_SHA256)return {status:'requirement-mismatch'};
 if(!validCandidate(candidate))return {status:'invalid-candidate'};
 if(!z3||z3.code||!z3.file)return {status:'inconclusive',reason:'solver-unavailable'};
 const comparison=candidate.items[1];
 const sum=xs=>xs.length===1?'v_'+xs[0]:`(+ ${xs.map(x=>'v_'+x).join(' ')})`;
 const candidateFormula=`(and active (${OPS[comparison.op]} ${sum(comparison.left)} ${sum(comparison.right)}))`;
 // Independently written evaluator formula, not derived from candidate or caller input.
 const evaluatorFormula='(and active (<= (+ v_consumed v_reserved v_quota) v_limit))';
 const declarations=NAMES.map(n=>`(declare-const v_${n} Int)\n(assert (>= v_${n} 0))`).join('\n');
 const input=`(set-logic QF_LIA)\n(declare-const active Bool)\n${declarations}\n(assert (xor ${evaluatorFormula} ${candidateFormula}))\n(check-sat)\n`;
 const r=runZ3(z3.file,input,3000);
 if(r.error||r.signal||r.status!==0||!['sat','unsat'].includes(r.stdout.trim()))return {status:'inconclusive',reason:'solver-failure'};
 return {status:r.stdout.trim()==='unsat'?'equivalent':'counterexample',solver:r.stdout.trim()};
}
module.exports={CONTRACT,REQUIREMENT,REQUIREMENT_SHA256,scriptedCandidate,validCandidate,verify};
