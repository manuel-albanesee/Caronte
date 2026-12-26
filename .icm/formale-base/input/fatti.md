# Fatti per la PR 1 (P00: baseline permanente dei difetti noti)
Base Git `6ed33f2` (main). Origine: analisi già eseguita dal coordinatore; ogni difetto sotto è stato riprodotto su main.

## Richiesta
manuel: implementare tutta la verifica formale (P00-P10) in PR piccole. Questa PR NON corregge nulla e NON tocca codice di produzione: aggiunge in `tests/` prove permanenti, deterministiche, eseguite dalla CI (`node --test tests/*.test.cjs`, Ubuntu e Windows, Node 22 e 24). Le PR successive correggono i difetti; il gate formale (PR 2) leggerà il registro dei difetti.

## Proposta del coordinatore (da confermare o cambiare)
- Registro `tests/fixtures/formal/findings.json`: per ogni difetto id, proprietà F, casi T, stato `aperto|corretto`, file di produzione, PR prevista.
- Helper `tests/helpers/formal-lab.cjs`: repository temporanei, interleaving deterministico, funzione "difetto noto" (xfail stretto): esegue la proprietà CORRETTA; se lo stato è `aperto` il test passa soltanto se la proprietà fallisce con l'errore di violazione atteso (non un errore qualsiasi, che resta un fallimento); se è `corretto` la proprietà deve valere. Così chi corregge cambia solo lo stato e una correzione non dichiarata o una regressione fa fallire la CI.
- Test `tests/formal-baseline.test.cjs` (o più file) più autotest dell'helper e coerenza registro/test (ogni voce ha un test, ogni test una voce).
- Interleaving in un solo processo: si sostituisce fs.readFileSync durante la prima chiamata e, alla prima lettura di active.json, si esegue la seconda operazione. Deterministico, senza sleep. In più, al massimo una prova con due processi veri coordinati da barriera via `node -r preload` (T03 dice «due processi»): valutare costo e portabilità Windows.

## Difetti da coprire
| id | prop | casi | difetto | codice |
|---|---|---|---|---|
| R1 | F01 | T03 | due worker dello stesso profilo ricevono entrambi il permesso alla prima scrittura | delivery.cjs:515 |
| R2a | F02 | T05 | evento tardivo del vecchio worker si lega alla nuova delega (stesso file), poi il worker legittimo è negato | delivery.cjs:476,515 |
| R2b | F02 | T05 | il vecchio hook, letto active.json, risalva la delega A chiusa sopra la B | delivery.cjs:515 |
| R3a | F11 | T23 | settle accetta un verify che contiene solo il testo `quality-receipt.cjs check` | light-path.cjs:159-177 |
| R3b | F11 | T24 | un settled.json non JSON fa sparire il debito | light-path.cjs debtOf |
| R4 | F04 | T30 | handle PTC resta leggibile dopo che l'input è diventato un link verso fuori root con stessi byte (lettura nuova negata) | ptc-local.cjs fingerprintOf |
| R5 | F05 | T13 | cambiare policy.json non invalida la ricevuta ICM | icm.cjs:50-56 |
| R6a | F07 | T17 | due chiamate CLI PTC registrate nello stesso millisecondo: la seconda non è contata | coordinator-budget.cjs |
| R6b | F07 | T02 | policy corrotta: Read del coordinatore resta ammesso (fail-open) | policy.cjs/coordinator-budget.cjs |
| R7a | F10 | T27 | impronta dell'autopilota non cambia se cambia policy.json, e la continuazione prosegue | autopilot.cjs:171-184 |
| R7b | F10 | T28 | `autopilot.cjs stop` da CLI durante onStop va perso: lo stato torna `on` | autopilot.cjs save |
| R7c | F10 | T27 | file non tracciati: `clean` resta true | autopilot.cjs:182 |
Fuori da questa PR (servono fixture di apply isolato): T14-T16, T31, trattati nella PR 12.

## Vincoli tecnici
- Windows: R4 usa symlink; se creare un link dà EPERM il test si salta con motivo. Hook come processi: `process.execPath`. Percorsi con `path.join`, cleanup con `fs.rmSync(..., {recursive, force})`.
- L'ambiente della CI o di chi esegue può avere CARONTE_*, CLAUDE_* e NODE_OPTIONS: vanno tolti. Lo helper esistente cleanEnv in tests/isolation-notice.test.cjs è un esempio.
- Il coordinatore esegue i test mirati; suite completa solo in CI (decisione di manuel: modalità light). Solo file di test: crapper e mutator non si applicano (quality-receipt esclude tests/ con TEST_PATTERN), va detto con motivo nel contratto.
- worker implementazione-sonnet: 12 turni. Le fixture qui sotto sono già funzionanti, vanno adattate, non reinventate.
- Una fase ICM non deve modificare gli input di una fase precedente.
- tests/light-path.test.cjs ha fixture proprie non esportate (repo, mkDebt, mkRun, transferred). Riga 499-548 sotto.

## Script funzionanti del coordinatore (argomento 1 = root dei sorgenti)
### lib.cjs
```js
'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),{spawn,spawnSync}=require('child_process');
for(const k of Object.keys(process.env))if(/^(CARONTE_|CLAUDE_)/.test(k)||k==='NODE_OPTIONS')delete process.env[k];
const src=fs.realpathSync(process.argv[2]);
const D=require(src+'/.claude/routing/delivery.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cz-'));process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
const git=(c,...a)=>{const r=spawnSync('git',a,{cwd:c,encoding:'utf8'});if(r.status)throw Error(r.stderr);return r.stdout.trim()};
let n=0;function repo(){let r=path.join(tmp,'r'+n++);fs.mkdirSync(r);r=fs.realpathSync(r);git(r,'init','-q');git(r,'config','user.name','f');git(r,'config','user.email','f@example.invalid');
 for(const f of['a.txt','b.txt'])fs.writeFileSync(r+'/'+f,f+'\n');git(r,'add','.');git(r,'commit','-qm','x');return r}
const P='implementazione-haiku',S='sess';
const plan=(r,files)=>D.plan(r,{profile:P,files,tests:[],noTestsReason:'fixture'});
const auth=(r,p)=>D.authorize(r,p.id,{session_id:S,tool_input:{subagent_type:P}});
const ev=(r,a,f='a.txt')=>({cwd:r,session_id:S,agent_id:a,agent_type:P,hook_event_name:'PreToolUse',tool_name:'Write',tool_input:{file_path:f}});
const hook=(r,e)=>new Promise((ok,ko)=>{const c=spawn(process.execPath,[src+'/.claude/hooks/enforce-worker.cjs'],{cwd:r,env:{...process.env,CLAUDE_PROJECT_DIR:r},stdio:['pipe','pipe','inherit']});let o='';c.stdout.on('data',d=>o+=d);c.on('error',ko);c.on('close',()=>ok(o.trim()?'DENY: '+JSON.parse(o).hookSpecificOutput.permissionDecisionReason:'ok'));c.stdin.end(JSON.stringify(e))});
const active=r=>{try{return JSON.parse(fs.readFileSync(r+'/.git/claude-routing-work/active.json'))}catch{return null}};
module.exports={src,D,git,repo,plan,auth,ev,hook,active,fs,path,tmp};

```
### race.cjs
```js
const {repo,plan,auth,ev,hook,D}=require('./lib.cjs');const N=+process.argv[3];
(async()=>{let both=0,loserLater={};const t=Date.now();let i=0;
 for(;i<N&&Date.now()-t<70000;i++){const r=repo(),p=plan(r,['a.txt']);auth(r,p);
  if(i===0){try{auth(r,p);console.log('seconda delega con lo stesso REVIEW_ID prima del binding: ammessa')}catch(e){console.log('seconda delega: '+e.message)}}
  const d=await Promise.all([hook(r,ev(r,'A')),hook(r,ev(r,'B'))]);
  if(d[0]==='ok'&&d[1]==='ok'){both++;if(both<=5){const l=[await hook(r,ev(r,'A')),await hook(r,ev(r,'B'))];loserLater[l.filter(x=>x!=='ok').length]=(loserLater[l.filter(x=>x!=='ok').length]||0)+1}}}
 console.log(JSON.stringify({prove:i,doppioPermesso:both,chiamataDopo_negati:loserLater,sec:(Date.now()-t)/1000}))})();

```
### rest.cjs
```js
const L=require('./lib.cjs');const {src,D,repo,plan,auth,ev,hook,active,fs,path,tmp}=L;const out=(k,v)=>console.log(k+': '+JSON.stringify(v));
(async()=>{
 {// R2a file in comune
  const r=repo(),p=plan(r,['a.txt']);auth(r,p);await hook(r,ev(r,'OLD'));D.review(r,p.id);const q=plan(r,['a.txt']);auth(r,q);
  out('R2a stesso file: evento del vecchio worker',await hook(r,ev(r,'OLD')));out('R2a poi worker legittimo',await hook(r,ev(r,'NEW')))}
 {// file disgiunti
  const r=repo(),p=plan(r,['a.txt']);auth(r,p);await hook(r,ev(r,'OLD'));D.review(r,p.id);const q=plan(r,['b.txt']);auth(r,q);
  out('R2a file diversi: vecchio worker',await hook(r,ev(r,'OLD')));out('  worker legittimo',await hook(r,ev(r,'NEW','b.txt')))}
 {// review tra lettura e salvataggio: in-process, senza altro piano; con B autorizzato
  const r=repo(),p=plan(r,['a.txt']);auth(r,p);const rf=fs.readFileSync;let done=false,q;
  fs.readFileSync=function(f,...a){const x=rf.call(fs,f,...a);if(!done&&String(f).endsWith('active.json')){done=true;D.review(r,p.id);q=plan(r,['a.txt']);auth(r,q)}return x};
  let res='ok';try{D.enforceWorker(r,ev(r,'OLD'))}catch(e){res='DENY '+e.message}fs.readFileSync=rf;
  const a=active(r);out('R2b review+nuova delega dentro la finestra',{res,activeE:a&&(a.id===p.id?'A (chiuso)':'B (corretto)'),agent:a&&a.agent})
  const t=process.hrtime.bigint();const z=repo(),y=plan(z,['a.txt']);auth(z,y);const t1=process.hrtime.bigint();D.review(z,y.id);const y2=plan(z,['a.txt']);auth(z,y2);out('R2b ms minimi review+plan+authorize',Number(process.hrtime.bigint()-t1)/1e6);
  const z3=repo(),y3=plan(z3,['a.txt']);auth(z3,y3);let ta;fs.readFileSync=function(f,...a){const x=rf.call(fs,f,...a);if(!ta&&String(f).endsWith('active.json'))ta=process.hrtime.bigint();return x};D.enforceWorker(z3,ev(z3,'X'));out('R1/R2b finestra lettura->salvataggio ms',Number(process.hrtime.bigint()-ta)/1e6);fs.readFileSync=rf}
 {// autopilota: stop durante onStop
  const ap=require(src+'/.claude/routing/autopilot.cjs');const r=repo();const put=(p,v)=>{const t=path.join(r,p);fs.mkdirSync(path.dirname(t),{recursive:true});fs.writeFileSync(t,typeof v==='string'?v:JSON.stringify(v))};
  put('.icm/j/c.md','c');put('.icm/j/i.md','i');put('.claude/routing/policy.json','{}');const m='.icm/j/run.json';
  put(m,{version:1,runId:'p',stages:[{id:'one',contract:'.icm/j/c.md',dependsOn:[],inputs:['.icm/j/i.md'],outputs:['.icm/j/o.md'],verify:{command:'node',args:['-e','0']}}]});L.git(r,'add','.');L.git(r,'commit','-qm','y');
  const tr=path.join(tmp,'t.jsonl'),prompt='autopilota approva '+m+' '+ap.fingerprint(r,m).short;const as={type:'assistant',message:{usage:{},content:[]}};const wr=n=>fs.writeFileSync(tr,[{type:'user',origin:{kind:'human'},message:{content:prompt}},...Array(n).fill(as)].map(x=>JSON.stringify(x)).join('\n'));
  const e={session_id:'s1',transcript_path:tr,cwd:r};wr(1);const t=Date.now();ap.onPrompt(r,{...e,prompt},t);ap.onStop(r,e,t+1);wr(2);
  const rf=fs.readFileSync;let d=false;fs.readFileSync=function(f,...a){const x=rf.call(fs,f,...a);if(!d&&f===tr){d=true;ap.main(['stop','s1'],{CLAUDE_PROJECT_DIR:r},()=>{})}return x};
  const o=ap.onStop(r,e,t+2);fs.readFileSync=rf;out('R7 stop da CLI durante onStop',{decision:o&&o.decision,stato:ap.readState(r,'s1').status})}
 {// R4 con ricetta ammessa
  const B=src+'/tools/ptc-local/';const {dispatch,createSession}=require(B+'ptc-mcp-server.cjs');const root=path.join(tmp,'ptc');fs.mkdirSync(root);L.git(root,'init','-q');fs.writeFileSync(root+'/p.txt','x\n');fs.writeFileSync(tmp+'/out.txt','x\n');fs.writeFileSync(root+'/.env','k\n');
  const s=createSession({root,enabled:true,cache:true});let i=0;const c=async p=>{const r=await dispatch({id:++i,method:'tools/call',params:{name:'ptc_run',arguments:{plan:JSON.stringify(p)}}},s);return JSON.parse(r.result.content[0].text)};
  out('PTC piano libero',(await c({version:1,steps:[{id:'a',tool:'readFile',args:{path:'.env'}}],output:'a'})).error.code);
  const q={recipe:'file_stats',glob:'p.txt',store:true};const h=await c(q);out('store',h);const h2=await c({...q,glob:'p.txt'});
  fs.unlinkSync(root+'/p.txt');fs.symlinkSync(tmp+'/out.txt',root+'/p.txt');out('R4 lettura nuova dopo link esterno',await c({recipe:'file_stats',glob:'p.txt'}));out('R4 handle vecchio',await c({handle:h.handle,op:'get'}));
  fs.writeFileSync(tmp+'/out.txt','y\n');out('R4 handle vecchio, contenuto diverso',await c({handle:h.handle,op:'get'}));s.store.clear();s.cache.clear()}
 {// B02-B04 con CLI
  const pol=require(src+'/.claude/routing/policy.cjs'),H=require(src+'/.claude/hooks/coordinator-budget.cjs');const r=repo();fs.mkdirSync(r+'/.claude/routing',{recursive:true});const pj=JSON.parse(fs.readFileSync(src+'/.claude/routing/policy.json'));pj.coordinator.strict={...pj.coordinator.strict,maxReads:1};fs.writeFileSync(r+'/.claude/routing/policy.json',JSON.stringify(pj));
  const env={...process.env,CLAUDE_PROJECT_DIR:r,CARONTE_DELEGATION:'strict'};pol.newTurn(pol.load(r,env),r,{session_id:'b',prompt:'x'});const call=(t,i)=>H.run({session_id:'b',cwd:r,hook_event_name:'PreToolUse',tool_name:t,tool_input:i},env)?.hookSpecificOutput?.permissionDecision||'ok';
  out('R6 ptc_run coordinatore',call('mcp__ptc__ptc_run',{plan:'x'}));const cli={command:'node tools/ptc-local/ptc-local.cjs -'};const a=call('Bash',cli),b=call('Bash',cli);
  const lg=r+'/.git/claude-routing-work/ptc-local/calls.jsonl';fs.mkdirSync(path.dirname(lg),{recursive:true});const hs=pol.readState(r,'b');const ts=Date.now()-1;hs.state.ptcSeenAt=ts-10;fs.writeFileSync(hs.file,JSON.stringify(hs.state));fs.appendFileSync(lg,JSON.stringify({at:ts,calls:1})+'\n');const c1=call('Bash',cli),r1=pol.readState(r,'b').state.reads;fs.appendFileSync(lg,JSON.stringify({at:ts,calls:1})+'\n');call('Bash',cli);
  out('R6 CLI via Bash',{primaDelLog:[a,b],dopoLog:c1,reads:r1,readsDopoStessoMs:pol.readState(r,'b').state.reads});fs.writeFileSync(r+'/.claude/routing/policy.json','x');out('R6 policy corrotta, Read',call('Read',{file_path:'a.txt'}))}
})();

```
### r4.cjs
```js
const {src,git,fs,path,tmp}=require('./lib.cjs');(async()=>{const {dispatch,createSession}=require(src+'/tools/ptc-local/ptc-mcp-server.cjs');const root=path.join(tmp,'ptc');fs.mkdirSync(root);process.chdir(root);git(root,'init','-q');fs.writeFileSync('p.txt','x\n');fs.writeFileSync('../out.txt','x\n');
const s=createSession({root,enabled:true,cache:true});let i=0;const c=async p=>{const r=await dispatch({id:++i,method:'tools/call',params:{name:'ptc_run',arguments:{plan:JSON.stringify(p)}}},s);return r.result.content[0].text};
for(const q of [{recipe:'multi_grep',patterns:['x'],glob:'*.txt'},{recipe:'file_stats',glob:'*.txt'},{recipe:'file_stats',glob:'**/*.txt'}]){const h=JSON.parse(await c({...q,store:true}));console.log(q.recipe,q.glob,'store',h.bytes);console.log(' get',(await c({handle:h.handle,op:'get'})).slice(0,160));fs.unlinkSync('p.txt');fs.symlinkSync('../out.txt','p.txt');console.log(' nuova lettura',(await c(q)).slice(0,160));console.log(' handle dopo link',(await c({handle:h.handle,op:'get'})).slice(0,160));fs.unlinkSync('p.txt');fs.writeFileSync('p.txt','x\n')}
s.store.clear();s.cache.clear()})().finally(()=>process.chdir('/tmp'))

```
### Esiti su main
R1 66/150 doppi permessi senza barriera; R2a OLD ok, NEW negato «Il piano è assegnato a un altro worker.»; R2b active.json torna alla delega A; R4 handle vecchio risponde ok dopo il link; R6a reads non aumenta; R6b "ok"; R7b stato "on".
### Fixture autopilota (estratto)
```js
const t = Date.parse('2026-12-26T12:00:00Z');
function fixture(fn) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-ap-probe-'));
  const root = path.join(temp, 'repo');
  fs.mkdirSync(root);
  const git = (...args) => cp.execFileSync('git', args, {cwd:root, stdio:['ignore','pipe','pipe']});
  const put = (p,v) => {const target = path.join(root,p);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,typeof v==='string'?v:JSON.stringify(v));};
  const manifest = '.icm/job/run.json', contract = '.icm/job/contract.md';
  put(contract,'approve a documentation task');
  put('.claude/routing/policy.json','{}');
  put('.icm/job/input.md','input');
  put(manifest,{version:1,runId:'probe',stages:[{id:'one',contract,dependsOn:[],inputs:['.icm/job/input.md'],outputs:['.icm/job/output.md'],verify:{command:process.execPath,args:['-e','process.exit(0)']}}]});
  git('init','-q');git('add','.');git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','commit','-qm','fixture');
  const session_id = 'probe-session';
  const transcript_path = path.join(temp,'transcript.jsonl');
  const event = {session_id,transcript_path,cwd:root};
  const prompt = 'autopilota approva '+manifest+' '+ap.fingerprint(root,manifest).short;
  let rows = [];
  function transcript(rs) { rows=rs;fs.writeFileSync(transcript_path,rows.map(r=>JSON.stringify(r)).join('\n')+'\n'); }
  const human = (content=prompt)=>({type:'user',origin:{kind:'human'},message:{content}});
  const assistant = (usage={input_tokens:10,output_tokens:5})=>({type:'assistant',message:{usage,content:[]}});
  const submit = (text=prompt, now=t) => ap.onPrompt(root,{...event,prompt:text},now);
  const stop = (now=t+1) => ap.onStop(root,event,now);
  const read = ()=>ap.readState(root,session_id);
  const activate = () => {transcript([human(),assistant()]);submit();const out=stop();assert.equal(out?.decision,'block');assert.equal(read().status,'on');return out;};
  try {return fn({root,manifest,contract,put,event,prompt,transcript,human,assistant,submit,stop,read,activate});}
  finally {fs.rmSync(temp,{recursive:true,force:true});}
}
function test(id,expected,fn) {
  try {const detail=fixture(fn); results.push({id,expected,status:'OBSERVED',detail});}
  catch (e) {failures++;results.push({id,expected,status:'HARNESS_FAIL',detail:e.stack});}
}
test('AP01','valid approval activates and emits continuation',c=>{
  let out=c.activate();assert.equal(c.read().continuations,1);return {decision:out.decision,state:c.read().status,continuations:c.read().continuations};
63:test('AP07','effective policy is not part of current fingerprint (characterization)',c=>{
64-  c.activate();const before=c.read().fingerprint;c.put('.claude/routing/policy.json','{"mode":"strict"}');const fp=ap.fingerprint(c.root,c.manifest);assert.equal(fp.fingerprint,before);
65-  c.transcript([c.human(),c.assistant(),c.assistant()]);const out=c.stop(t+2);assert.equal(out?.decision,'block');return {fingerprintUnchanged:true,trackedClean:fp.clean,decision:out.decision,qualification:'autopilot continuation only; separate delegation gate may deny'};
66-});
67:test('AP08','untracked file is not included in git diff --quiet HEAD clean check (characterization)',c=>{
68-  c.put('untracked.txt','fixture');
69-  const fp=ap.fingerprint(c.root,c.manifest);assert.equal(fp.clean,true);c.activate();return {untrackedExists:true,fingerprintClean:fp.clean,state:c.read().status};
70-});
71-test('AP09','human phase pauses automatic continuation',c=>{
72-  const data=JSON.parse(fs.readFileSync(path.join(c.root,c.manifest),'utf8'));data.stages[0].human='review needed';c.put(c.manifest,data);
```
### tests/light-path.test.cjs (fixture del debito)
```js
  qualityExt: ['.js', '.cjs', '.mjs'], docExt: ['.md', '.txt', '.json', '.yml', '.yaml', '.toml'],
};
const LT = { keywords: ['migrazione', 'pipeline', 'fasi'], minPaths: 5, minLength: 1200 };
const POLICY = { lightPath: LP, largeTask: LT };
const REASON = 'correzione puntuale di un bug nel modulo';
const OBJ = 'Correggi il bug in src/a.js';
const NODE_TEST = { runner: 'node', file: 'tests/a.test.cjs', because: 'copre il modulo' };

function mkPlan(r, o = {}) {
  const spec = { profile: 'implementazione-sonnet', files: o.files || ['src/a.js'], tests: o.tests || [NODE_TEST] };
  if (o.criteria !== null) spec.criteria = o.criteria || [{ id: 'c1', description: 'funziona' }];
  if (o.noTests) { spec.tests = []; spec.noTestsReason = 'nessun test pertinente'; }
  return delivery.loadPlan(r.root, delivery.plan(r.root, spec).id);
}
function G(r, plan, o = {}) {
  const ctx = { write: true, objective: OBJ, mode: 'balanced', ...(o.ctx || {}) };
  const env = { UB_TOOLS_DIR: r.tools, ...(o.env || {}) };
  return L().gate(o.policy || POLICY, r.root, o.meta || { light: REASON }, plan, ctx, env);
}
function denied(fn, expected) {
  assert.throws(fn, (e) => {
    assert.equal(e.reason, 'icm_gate');
    if (expected instanceof RegExp) assert.match(e.message, expected); else assert.equal(e.message, expected);
    return true;
  });
}

const stateDir = (r, id) => path.join(r.root, '.git', 'claude-routing-work', id);
const setState = (r, id, name, data) => {
  fs.mkdirSync(stateDir(r, id), { recursive: true });
  fs.writeFileSync(path.join(stateDir(r, id), name), JSON.stringify(data));
};
const getState = (r, id, name) => JSON.parse(fs.readFileSync(path.join(stateDir(r, id), name), 'utf8'));
const hasState = (r, id, name) => fs.existsSync(path.join(stateDir(r, id), name));
const isCode = (f) => /^src\/[^/]+\.js$/.test(f);

function mkDebt(r, plan, o = {}) {
  const changed = o.changed || plan.files.filter(isCode);
  for (const f of changed) put(r.root, f, 'changed by ' + plan.id + '\n');
  setState(r, plan.id, 'light.json', { id: plan.id, ...(o.remediates ? { remediates: o.remediates } : {}), codeFiles: changed.filter(isCode) });
  if (!o.noReview) setState(r, plan.id, 'review.json', { changed, diff: o.diff || 'present', checks: o.checks || 'fail' });
  return plan.id;
}
});
test('9b rimedio ICM: X inesistente negato', () => {
  const r = repo(), run = mkRun(r), missing = crypto.randomUUID();
  denied(() => G(r, null, { meta: { remedy: missing }, ctx: { run: run.run, stage: run.stage } }), NOT_OPEN(missing));
});
test('18 trasferimento: commit senza genitore sulla baseline, ref e transferred.json', () => {
  const r = repo(), px = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = mkDebt(r, px), run = mkRun(r);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  const t = getState(r, x, 'transferred.json');
  assert.deepEqual(Object.keys(t).sort(), ['baseCommit', 'manifest', 'ref', 'stage']);
  assert.equal(t.ref, 'refs/caronte/light/' + x);
  assert.equal(t.stage, run.stage);
  assert.equal(g(r.root, ['rev-parse', t.ref]).trim(), t.baseCommit);
  assert.equal(g(r.root, ['rev-parse', t.baseCommit + '^{tree}']).trim(), px.baseline);
  assert.doesNotMatch(g(r.root, ['cat-file', '-p', t.baseCommit]), /^parent /m);
  const again = repo(); // riproducibile: stessa baseline, stesso commit
  assert.match(t.baseCommit, /^[0-9a-f]{40}$/);
  assert.ok(again.root);
});
test('18 trasferimento: quality-receipt review --base light:X dà ranges non vuoti', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r);
  assert.throws(() => qr.review(r.root, run.dir, { base: 'light:' + x }), /transferred\.json mancante/);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  g(r.root, ['add', 'src/a.js', 'src/b.js']);
  g(r.root, ['commit', '-q', '-m', 'x modifica']);
  const data = qr.review(r.root, run.dir, { base: 'light:' + x });
  assert.ok(data.files.length > 0);
  assert.ok(data.files.every((f) => f.ranges.length > 0));
});
test('18 trasferimento: X non UUID rifiutato senza creare file né ref', () => {
  const r = repo(), run = mkRun(r);
  denied(() => G(r, null, { meta: { remedy: '../x' }, ctx: { run: run.run, stage: run.stage } }), /ID non valido: \.\.\/x/);
  assert.equal(g(r.root, ['for-each-ref', 'refs/caronte']), '');
  assert.equal(fs.existsSync(path.join(r.root, '.git', 'claude-routing-work')), false);
  assert.equal(fs.existsSync(path.join(r.root, '.git', 'x')), false);
});

// ---------------------------------------------------------------- settle (19)
function transferred(r, o = {}) {
  const x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r, o);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  return { x, run };
}
const runCheck = (r, run) => icm.check(icm.loadRun(r.root, run.run), run.stage);
test('19 settle: ricevuta valida con quality-receipt.cjs check nel verify scrive settled.json', () => {
  const r = repo(), { x, run } = transferred(r);
  runCheck(r, run);
  const receipt = path.join(r.root, '.icm', 'rim', '.state-rim', '01_fix.json');
  const s = L().settle(r.root, x);
  const saved = getState(r, x, 'settled.json');
  assert.deepEqual(s, saved);
  assert.equal(saved.esito, 'icm');
  assert.equal(saved.manifest, run.run);
  assert.equal(saved.stage, run.stage);
  assert.equal(saved.receiptSha256, sha256(fs.readFileSync(receipt)));
  assert.equal(Number.isNaN(Date.parse(saved.at)), false);
  assert.equal(L().debt(r.root), null);
  put(r.root, 'src/a.js', 'la ricevuta decade\n');
  assert.equal(icm.valid(icm.loadRun(r.root, run.run), run.stage).ok, false);
  assert.equal(L().debt(r.root), null);
  assert.equal(G(r, null, { meta: {}, ctx: { run: '.icm/altro/run.json', stage: '01_a' } }).mode, 'icm');
});
132:function debtOf(root, id) {
133-  const owner = transferOwner(root, id);
134-  const remediates = state(root, id, 'light.json').remediates;
135-  return {
136-    id,
137-    codeFiles: codeFilesOf(root, id),
138-    allCode: allCode(root, id),
139-    baseline: baselineOf(root, id),
140-    ...(remediates ? { remediates } : {}),
141-    ...(owner ? { transferred: state(root, owner, 'transferred.json') } : {}),
142-  };
143-}
144-function openDebts(root) {
```
