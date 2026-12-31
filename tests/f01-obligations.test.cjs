'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {checkModel} = require('../formal/synthesis/obligations.cjs');
const v = name=>({op:'var',name}), n = value=>({op:'nat',value}), b = value=>({op:'bool',value});
const op = (op,left,right)=>({op,left,right});
const model = () => ({inputs:[{name:'q',type:'nat'}],state:[],outputs:[{name:'o',type:'nat'}],domain:op('le',v('q'),n(2)),initial:b(true),guards:[{name:'valid',expr:b(true)}],admission:op('le',v('q'),n(1)),rejection:op('lt',n(1),v('q')),relation:op('eq',v('o'),v('q')),unique:true});
test('dominio, guardie, ammissione, rifiuto, totalità e unicità con Z3 reale',()=>{ const r=checkModel(model()); assert.equal(r.pass,true); assert.equal(r.totality.status,'unsat'); assert.equal(r.uniqueness.status,'unsat'); });
test('diagnostiche distinte per vuoto, rifiuto totale e relazione sottodeterminata',()=>{let m=model(); m.domain=b(false); assert.ok(checkModel(m).diagnostics.includes('DOMAIN_EMPTY')); m=model(); m.admission=b(false); assert.ok(checkModel(m).diagnostics.includes('ADMISSION_UNREACHABLE')); m=model(); m.relation=b(true); const r=checkModel(m); assert.ok(r.diagnostics.includes('OUTPUT_NON_UNIQUE')); assert.equal(r.pass,false); });
test('output mancante e guardia irraggiungibile impediscono avanzamento',()=>{let m=model(); m.relation=b(false); assert.ok(checkModel(m).diagnostics.includes('OUTPUT_MISSING')); m=model(); m.guards[0].expr=b(false); assert.ok(checkModel(m).diagnostics.includes('GUARD_UNREACHABLE:valid')); });
test('snapshot incompleto e riferimenti a output nel dominio rifiutati prima del solver',()=>{assert.throws(()=>checkModel(require('../evidence/F01.02.04/snapshot.json')),{code:'FV_OBLIGATIONS_INCOMPLETE'}); let m=model(); m.domain=op('le',v('o'),n(1)); assert.throws(()=>checkModel(m),/irrisolto/); });
test('B01: modello tracciato, tutti gli obblighi e testimoni con Z3 reale',()=>{
 const {buildModel,verifyB01}=require('../formal/synthesis/b01.cjs');
 const m=buildModel(), r=verifyB01(); assert.equal(r.pass,true); assert.equal(r.guards.length,3); assert.ok(r.guards.every(g=>g.status==='sat' && g.witness)); assert.equal(r.totality.status,'unsat'); assert.equal(r.uniqueness.status,'unsat');
 // Sulla soglia il risultato ammesso è unico; sopra soglia è negato e sospeso prevale.
 const eq=(x,y)=>op('eq',x,n(y));
 const constrain=(m,condition)=>{m.domain=op('and',m.domain,condition);return m;};
 let boundary=constrain(buildModel(),op('and',eq(v('consumed'),0),op('and',eq(v('reserved'),0),op('and',eq(v('quota'),10),eq(v('limit'),10))))); boundary.guards=[{name:'boundary',expr:boundary.admission}]; boundary.rejection=b(true); assert.equal(checkModel(boundary).admission.status,'sat');
 const forceWrong=(m, caseExpr, wrong)=>{m.admission=caseExpr; m.relation=op('and',m.relation,eq(v('decision'),wrong)); return checkModel(m).totality.status;};
 assert.equal(forceWrong(boundary,boundary.admission,1),'sat');
 const over=buildModel(); const overCase=op('and',op('implies',v('suspended'),b(false)),op('and',eq(v('consumed'),0),op('and',eq(v('reserved'),0),op('and',eq(v('quota'),11),eq(v('limit'),10))))); assert.equal(forceWrong(over,overCase,2),'sat');
 const suspended=buildModel(); assert.equal(forceWrong(suspended,v('suspended'),2),'sat');
 let missing=buildModel(); missing.relation=b(false); assert.ok(checkModel(missing).diagnostics.includes('OUTPUT_MISSING'));
 let loose=buildModel(); loose.relation=b(true); assert.ok(checkModel(loose).diagnostics.includes('OUTPUT_NON_UNIQUE'));
 let empty=buildModel(); empty.domain=b(false); assert.ok(checkModel(empty).diagnostics.includes('DOMAIN_EMPTY'));
 let reject=buildModel(); reject.admission=b(false); assert.ok(checkModel(reject).diagnostics.includes('ADMISSION_UNREACHABLE'));
});
test('B01: ogni fonte alterata viene rifiutata',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'); const {sources}=require('../formal/synthesis/b01.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'b01-')); t.after(()=>fs.rmSync(dir,{recursive:true,force:true})); const file=path.join(dir,'altered');fs.writeFileSync(file,'alterata');
 for(const name of ['plan','extract','scope','snapshot']) assert.throws(()=>sources({[name]:file}),{code:'FV_B01_SOURCE'});
});
