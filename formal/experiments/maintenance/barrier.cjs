'use strict';
// Standalone experiment: only trusted same-UID host code may call these functions.
// No integration with production admission, rollback, grant or budget stores.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function authority(dir) {
 if(process.platform!=='linux'||!process.getuid||process.getuid()===0||process.getuid()!==process.geteuid()) throw Error('Host UID non valido');
 const s=fs.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077))throw Error('Host directory non protetta');
}
function read(dir) {
 const p=path.join(dir,'state.json'),s=fs.lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>131072)throw Error('Stato non protetto');
 const x=JSON.parse(fs.readFileSync(p,'utf8'));
 if(!x||Object.keys(x).sort().join()!=='entries,mode,revision,version'||x.version!==1||!['running','suspended'].includes(x.mode)||!Number.isSafeInteger(x.revision)||x.revision<0||!x.entries||Array.isArray(x.entries)||typeof x.entries!=='object'||Object.keys(x.entries).length>100||Object.entries(x.entries).some(([id,v])=>!/^r-[a-z0-9]{1,40}$/.test(id)||!v||Object.keys(v).sort().join()!=='budget,grant'||!['active','settled'].includes(v.grant)||!['uncertain','settled'].includes(v.budget))) throw Error('Stato non valido');
 return x;
}
function write(dir,x) {
 const tmp=path.join(dir,'.tmp-'+crypto.randomBytes(16).toString('hex'));let fd;
 try {fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(x)+'\n');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,path.join(dir,'state.json'));const d=fs.openSync(dir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}}
 finally {if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}}
}
// Crash or error retains lock; recovery is a trusted host decision, never automatic deletion.
class Denied extends Error {}
function locked(dir,fn){authority(dir);const p=path.join(dir,'.lock');fs.mkdirSync(p,0o700);try {const result=fn();fs.rmdirSync(p);return result;} catch(e) {if(e instanceof Denied) fs.rmdirSync(p); throw e;}}
function init(dir){return locked(dir,()=>{if(fs.existsSync(path.join(dir,'state.json')))throw new Denied('Stato già presente');write(dir,{version:1,revision:0,mode:'running',entries:{}});});}
function mutate(dir,fn){return locked(dir,()=>{const x=read(dir);fn(x);x.revision++;if(!Number.isSafeInteger(x.revision))throw Error('Revisione esaurita');write(dir,x);return structuredClone(x);});}
function admit(dir,id){return mutate(dir,x=>{if(x.mode!=='running')throw new Denied('Ammissioni sospese');if(!/^r-[a-z0-9]{1,40}$/.test(id)||Object.hasOwn(x.entries,id)||Object.keys(x.entries).length>=100)throw new Denied('ID non valido');x.entries[id]={grant:'active',budget:'uncertain'};});}
function suspend(dir){return mutate(dir,x=>{if(x.mode!=='running')throw new Denied('Già sospeso');x.mode='suspended';});}
// Trusted host reconciliation records observed terminal facts; no worker-supplied authorization.
function reconcile(dir,id,facts){return mutate(dir,x=>{if(x.mode!=='suspended'||!Object.hasOwn(x.entries,id)||!facts||Object.keys(facts).sort().join()!=='budget,grant'||!['active','settled'].includes(facts.grant)||!['uncertain','settled'].includes(facts.budget))throw new Denied('Riconciliazione non valida');const prior=x.entries[id];if((prior.grant==='settled'&&facts.grant!=='settled')||(prior.budget==='settled'&&facts.budget!=='settled'))throw new Denied('Regressione non ammessa');x.entries[id]={...facts};});}
function snapshot(dir){return locked(dir,()=>{const x=read(dir);if(x.mode!=='suspended'||Object.values(x.entries).some(e=>e.grant!=='settled'||e.budget!=='settled'))throw new Denied('Snapshot non sicuro');return structuredClone(x);});}
module.exports={init,admit,suspend,reconcile,snapshot};
