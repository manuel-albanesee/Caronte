'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../formal/synthesis/evidence.cjs');
const { expected } = require('../formal/synthesis/b01-evidence.cjs');
const { diagnoseInventory } = require('../formal/synthesis/release-diagnostic.cjs');
const manifest = require('../formal/synthesis/release-expected.json');
const registry = require('../formal/properties.json');
const queries = require('../formal/z3/expected.json');
const tools = require('../tools/formal-tools/formal-tools.cjs');
function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'f0602-inventory-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const files=Object.fromEntries(E.FIELDS.map(k=>[k,k+'.json']));
 for (const [k,v] of Object.entries(files)) fs.writeFileSync(path.join(root,v),k);
 fs.writeFileSync(path.join(root,files.specification),JSON.stringify(expected));
 fs.copyFileSync(path.join(tools.toolsRoot(process.env,os.homedir()),'manifest.json'),path.join(root,files.toolchain));
 const write=(op)=>{ const x=JSON.stringify({op}); fs.writeFileSync(path.join(root,files.source),x); fs.writeFileSync(path.join(root,'candidate.json'),x); };
 write('le');
 const current={root,files,artifactRoot:root};
 const report=()=>E.create({...current,artifact:'candidate.json',state:'solver-result',property:'B01.threshold',verifier:'b01-z3-v1'});
 const entry=()=>({obligation:'threshold',evidence:report()});
 return {root,files,current,write,entry};
}
const status=(f,entries)=>diagnoseInventory({entries,current:{'B01.threshold':f.current}}).properties.find(p=>p.property==='B01.threshold').obligations[0].status;
test('inventario indipendente copre ogni caso, modello e mutante del registro',()=>{
 for(const [name,p] of Object.entries(registry.properties)) {
  const row=manifest.properties.find(x=>x.property===name); assert.ok(row,name);
  assert.equal(row.obligations.filter(x=>x.kind==='test').length,Object.values(p.casi).flat().length,name);
  for(const group of ['regge','mutanti','raggiungibilita']) for(const name of p.tlc[group]) assert.ok(row.obligations.some(o=>o.id==='tlc:'+name));
  for(const q of queries.filter(x=>x.property===name)) assert.ok(row.obligations.some(o=>o.id==='z3:'+q.id));
  assert.equal(new Set(row.obligations.map(x=>x.id)).size,row.obligations.length,name);
 }
 const d=diagnoseInventory({entries:[],current:{}}); assert.equal(d.allowed,false); assert.equal(d.properties.length,Object.keys(registry.properties).length+1);
 assert.ok(d.properties.every(p=>p.obligations.every(o=>o.status==='missing')));
});
test('B01 reale: verifica, modifica e mutante non riusano il vecchio risultato',t=>{
 const f=fixture(t), first=f.entry(); assert.equal(status(f,[first]),'verified-bounded');
 f.write('lt'); assert.equal(status(f,[first]),'stale');
 const mutant=f.entry(); assert.equal(status(f,[mutant]),'refuted');
 f.write('le'); assert.equal(status(f,[mutant]),'stale'); assert.equal(status(f,[first]),'verified-bounded');
 fs.writeFileSync(path.join(f.root,f.files.specification),'altered'); assert.equal(status(f,[first]),'stale');
});
test('evidenze duplicate o riutilizzate, verificatore ignoto e solver assente sono distinti',t=>{
 const f=fixture(t), first=f.entry();
 assert.equal(status(f,[first,first]),'ambiguous');
 const other=structuredClone(first); other.evidence.property='F01'; other.obligation=manifest.properties.find(p=>p.property==='F01').obligations[0].id;
 assert.equal(status(f,[first,other]),'reused');
 const bad=structuredClone(first); bad.evidence.verifier='unknown'; assert.equal(status(f,[bad]),'unsupported');
 const old=process.env.CARONTE_FORMAL_TOOLS; process.env.CARONTE_FORMAL_TOOLS=path.join(f.root,'missing');
 try { assert.equal(status(f,[first]),'solver-failure'); } finally { if(old===undefined) delete process.env.CARONTE_FORMAL_TOOLS; else process.env.CARONTE_FORMAL_TOOLS=old; }
 assert.equal(diagnoseInventory({entries:[first],current:{'B01.threshold':f.current}}).allowed,false);
});
test('ogni riferimento e artefatto invalida deterministically; il riuso su un mutante è rifiutato',t=>{
 const f=fixture(t), first=f.entry();
 for (const key of E.FIELDS) {
  const file=path.join(f.root,f.files[key]), original=fs.readFileSync(file);
  fs.writeFileSync(file,Buffer.concat([original,Buffer.from('x')]));
  assert.equal(status(f,[first]),'stale',key);
  fs.writeFileSync(file,original);
 }
 const art=path.join(f.root,'candidate.json'), before=fs.readFileSync(art);
 fs.writeFileSync(art,'{}'); assert.equal(status(f,[first]),'stale'); fs.writeFileSync(art,before);
 const mutation=manifest.properties.flatMap(p=>p.obligations.filter(o=>o.kind==='mutation').map(o=>({property:p.property,id:o.id})))[0];
 const reused=structuredClone(first); reused.evidence.property=mutation.property; reused.obligation=mutation.id;
 const result=diagnoseInventory({entries:[first,reused],current:{'B01.threshold':f.current,[mutation.property]:f.current}});
 assert.equal(result.properties.find(p=>p.property===mutation.property).obligations.find(o=>o.id===mutation.id).status,'reused');
 assert.equal(status(f,[first,reused]),'reused');
});
