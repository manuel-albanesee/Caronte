'use strict';
// Proiezione esplicita di Start, Admit, PolicyChange, Revoke e Complete in Lifecycle.tla.
function check(events) {
  const s = { phase:'IDLE', generation:null, owner:null, pending:false, policy:0 };
  for (const [index, e] of events.entries()) {
    if (e.action === 'Start' && s.phase === 'IDLE' && e.generation) {
      s.phase='OPEN'; s.generation=e.generation;
    } else if (e.action === 'Admit' && s.phase === 'OPEN' && s.policy === 0 && e.generation === s.generation && e.owner) {
      s.phase='BOUND'; s.owner=e.owner; s.pending=true;
    } else if (e.action === 'PolicyChange' && s.policy === 0) {
      s.policy=1;
    } else if (e.action === 'Revoke' && ['OPEN','BOUND'].includes(s.phase)) {
      s.phase='DRAINING';
    } else if (e.action === 'Complete' && ['BOUND','DRAINING'].includes(s.phase) && s.pending && e.owner === s.owner) {
      s.pending=false;
    } else if (e.action !== 'Restart') return {ok:false,index};
    if (e.observed && (e.observed.phase !== s.phase || e.observed.generation !== s.generation ||
      e.observed.owner !== s.owner || e.observed.pending !== s.pending)) return {ok:false,index};
  }
  return {ok:true,state:s};
}
module.exports={check};
