'use strict';
// Isolated experiment. The calling service and the directory owner are the authority;
// it is not wired to the production FSR catalog. POSIX UID separation is required.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { candidate } = require('./pilot.cjs');
const { evaluateStrategy } = require('../../../.claude/routing/factory/catalog.cjs');
const { invalidate } = require('../../../.claude/routing/factory/invalidate.cjs');
const { locateZ3, runZ3 } = require('../../../.claude/routing/formal/z3.cjs');
const source = path.resolve(__dirname, '../../../.claude/routing/factory/catalog.cjs');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const digest = value => hash(JSON.stringify(value));
function authority(dir) {
 if (process.platform !== 'linux' || !process.getuid || process.getuid() === 0 || process.getuid() !== process.geteuid()) throw Error('UID authority non valida');
 const s = fs.lstatSync(dir);
 if (!s.isDirectory() || s.isSymbolicLink() || s.uid !== process.getuid() || (s.mode & 0o077)) throw Error('Directory non protetta');
}
function proof() {
 const z3 = locateZ3(); if (!z3.file || z3.code) throw Error('Z3 non disponibile');
 const q = '(declare-const x Int)(declare-const lo Int)(declare-const hi Int)(assert (<= lo hi))(assert (xor (and (<= lo x) (<= x hi)) (and (>= x lo) (>= hi x))))(check-sat)';
 const r = runZ3(z3.file, q, 5000); if (r.error || r.signal || r.status !== 0 || r.stdout.trim() !== 'unsat') throw Error('Prova inconclusiva');
 return { solver: z3.version, solverSha256: z3.sha256, querySha256: hash(q), result: 'unsat' };
}
function read(dir, lockedByCaller = false) {
 authority(dir); if (!lockedByCaller && fs.existsSync(path.join(dir,'.lock'))) throw Error('Catalogo bloccato'); const file = path.join(dir,'catalog.json');
 const s = fs.lstatSync(file); if (!s.isFile() || s.isSymbolicLink() || s.uid !== process.getuid() || (s.mode & 0o077) || s.size > 65536) throw Error('Catalogo non protetto');
 const x = JSON.parse(fs.readFileSync(file,'utf8'));
 if (x.format !== 1 || !['approved','revoked'].includes(x.status) || x.candidateDigest !== digest(candidate()) || x.sourceSha256 !== hash(fs.readFileSync(source)) || x.approval?.uid !== process.getuid() || x.approval?.candidateDigest !== x.candidateDigest || x.approval?.sourceSha256 !== x.sourceSha256 || x.proof?.result !== 'unsat') throw Error('Catalogo incompatibile');
 return x;
}
function write(dir, doc) {
 const tmp = path.join(dir, `.pending-${crypto.randomBytes(16).toString('hex')}`), target = path.join(dir,'catalog.json');
 let fd; try { fd = fs.openSync(tmp,'wx',0o600); fs.writeFileSync(fd,JSON.stringify(doc)+'\n'); fs.fsyncSync(fd); fs.closeSync(fd); fd=undefined; fs.renameSync(tmp,target); const d=fs.openSync(dir,'r'); try {fs.fsyncSync(d);} finally {fs.closeSync(d);} } finally { if(fd!==undefined) fs.closeSync(fd); try {fs.unlinkSync(tmp);} catch(e) {if(e.code!=='ENOENT') throw e;} }
}
function locked(dir, fn) { authority(dir); const lock=path.join(dir,'.lock'); fs.mkdirSync(lock,0o700); const result=fn(); fs.rmdirSync(lock); return result; }
function approve(dir) { return locked(dir,()=>{
 const target=path.join(dir,'catalog.json'); if(fs.existsSync(target)) throw Error('Catalogo già esistente');
 const c=candidate(), candidateDigest=digest(c), sourceSha256=hash(fs.readFileSync(source)), p=proof();
 const x={format:1,status:'approved',candidate:c,candidateDigest,sourceSha256,proof:p,approval:{uid:process.getuid(),candidateDigest,sourceSha256,at:new Date().toISOString()}}; write(dir,x); return x;
}); }
function evaluate(dir, input, reference) { return locked(dir,()=>{ const x=read(dir,true); if(x.status!=='approved' || reference?.version!==1 || reference?.candidateDigest!==x.candidateDigest || reference?.sourceSha256!==x.sourceSha256) throw Error('Strategia revocata o riferimento incompatibile'); return evaluateStrategy('interval-v1',input); }); }
function revoke(dir, nodes) { return locked(dir,()=>{ const x=read(dir,true); if(x.status!=='approved') throw Error('Già revocata'); const invalidation=invalidate(nodes,['strategy']); x.status='revoked'; x.revocation={uid:process.getuid(),at:new Date().toISOString(),invalidation}; write(dir,x); return invalidation; }); }
module.exports={approve,evaluate,revoke,read: dir => read(dir)};
