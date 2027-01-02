'use strict';
// Run separately for each checkout with the same fixture and verified toolchain.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), cp=require('node:child_process');
const kit=path.resolve(process.argv[2]), catalog=path.resolve(process.argv[3]);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'m0802-paired-'));
let solves=0, queries=[]; const spawn=cp.spawnSync;
cp.spawnSync=function(file,...args) { if(path.basename(String(file))==='z3') { solves++; queries.push(crypto.createHash('sha256').update(String(args[1]?.input || '')).digest('hex')); } return spawn.call(this,file,...args); };
const icm=require(path.join(kit,'.claude/routing/icm.cjs'));
const z=require(path.join(kit,'.claude/routing/formal/z3.cjs')).locateZ3(); if(!z.file) throw Error(JSON.stringify(z));
function put(f,s){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s);}
function snapshot(dir){const out={}; function walk(p){for(const e of fs.readdirSync(p,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const f=path.join(p,e.name);if(e.isDirectory())walk(f);else if(e.isFile())out[path.relative(dir,f)]=crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');else out[path.relative(dir,f)]='non-file';}}walk(dir);return out;}
function result(fn){try{const x=fn();return {ok:true,value:x};}catch(e){return {ok:false,code:e.code||null,message:e.message};}}
try {
 put(path.join(root,'contract.md'),'contract\n');put(path.join(root,'output.txt'),'output\n');
 const stage={id:'a',contract:'contract.md',inputs:[],outputs:['output.txt'],dependsOn:[],verify:{command:process.execPath,args:['-v']}};
 const manifest=()=>put(path.join(root,'run.json'),JSON.stringify({version:1,runId:'misura',stages:[stage]}));manifest();
 const original=result(()=>icm.gate(icm.loadRun(root,'run.json'),'a'));
 const originalVerdict=JSON.parse(fs.readFileSync(path.join(root,'.state-misura/plan-result.json'),'utf8')).code;
 fs.cpSync(path.join(catalog,'.claude/agents'),path.join(root,'.claude/agents'),{recursive:true});fs.mkdirSync(path.join(root,'.claude/routing'),{recursive:true});fs.copyFileSync(path.join(catalog,'.claude/routing/policy.json'),path.join(root,'.claude/routing/policy.json'));
 const missingClass=result(()=>icm.gate(icm.loadRun(root,'run.json'),'a')); const missingClassVerdict=JSON.parse(fs.readFileSync(path.join(root,'.state-misura/plan-result.json'),'utf8')).code;
 stage.class='sviluppo';stage.profile='implementazione-sonnet';manifest();fs.rmSync(path.join(root,'.state-misura'),{recursive:true,force:true});
 const run=icm.loadRun(root,'run.json');
 function measure(fn){let samples=[],outcomes=[],count=0,queryHashes=[];for(let i=0;i<33;i++){const n=solves,q=queries.length,t=process.hrtime.bigint(),r=result(fn),ms=Number(process.hrtime.bigint()-t)/1e6;if(i>=3){samples.push(ms);outcomes.push({ok:r.ok,code:r.code||null,status:r.value?.status||null,plannerCode:JSON.parse(fs.readFileSync(path.join(root,'.state-misura/plan-result.json'),'utf8')).code});count+=solves-n;queryHashes.push(...queries.slice(q));}}const sorted=[...samples].sort((a,b)=>a-b);return {warmup:3,n:30,solveCount:count,samplesMs:samples,p50Ms:sorted[14],p95Ms:sorted[28],queryHashes,outcomes};}
 const gate=measure(()=>icm.gate(run,'a'));const check=measure(()=>icm.check(run,'a'));
 let observe=null;if(typeof icm.consult==='function'){const before=snapshot(root), s=solves, verdict=result(()=>icm.consult(run,'a')), after=snapshot(root);observe={verdict,solves:solves-s,before,after,unchanged:JSON.stringify(before)===JSON.stringify(after)};}
 console.log(JSON.stringify({kit,node:process.version,platform:process.platform,solver:z,original:{result:original,verdict:originalVerdict},withCatalogNoClass:{result:missingClass,verdict:missingClassVerdict},gate,check,observe},null,2));
} finally {fs.rmSync(root,{recursive:true,force:true});}
