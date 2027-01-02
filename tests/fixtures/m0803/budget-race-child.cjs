'use strict';
const fs=require('node:fs');
const state=require('../../../.claude/routing/state.cjs');
const realLock=state.withLock;
const [root,held,release]=process.argv.slice(2);
state.withLock=(lock,action,options)=>realLock(lock,stillMine=>{
 fs.writeFileSync(held,'budget-lock-held');
 const end=Date.now()+10000;while(!fs.existsSync(release)){if(Date.now()>end)throw Error('timeout');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);}
 return action(stillMine);
},options);
const budget=require('../../../.claude/routing/formal/budget.cjs');
const result=budget.admit(root,{session:'s',requestId:'r',requestDigest:'body',decisionDigest:'decision',kind:'delega'},{mode:'enforce',budgetMode:'reserve',budgetLimitTokens:100,budgetSlots:1,lockWaitMs:1000});
if(result.outcome!=='accepted')throw Error('prenotazione non accettata');
