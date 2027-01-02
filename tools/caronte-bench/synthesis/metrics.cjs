'use strict';
// Metriche su osservazioni già raccolte. Non inventa dati mancanti né promuove strategie.
const outcomes = new Set(['accepted','rejected','timeout','inconclusive','false-positive','false-rejection','equivalent-mutant','unsupported-contract']);
function quantile(values, q) { if (!values.length) return null; const a=[...values].sort((x,y)=>x-y); return a[Math.ceil(q*a.length)-1]; }
function summarize(rows) {
 if (!Array.isArray(rows) || rows.some(r => !r || !outcomes.has(r.outcome) || !['cold','warm'].includes(r.temperature) || (r.cost !== null && (!Number.isFinite(r.cost) || r.cost < 0)) || (r.ms !== null && (!Number.isFinite(r.ms) || r.ms < 0)))) throw Error('Osservazioni non valide');
 const counts=Object.fromEntries([...outcomes].map(k=>[k,rows.filter(r=>r.outcome===k).length]));
 const accepted=counts.accepted, known=rows.every(r=>r.cost !== null), total=known ? rows.reduce((a,r)=>a+r.cost,0) : null;
 const latency=Object.fromEntries(['cold','warm'].map(k=>{const values=rows.filter(r=>r.temperature===k && r.ms !== null).map(r=>r.ms);return [k,{n:values.length,p50:quantile(values,.5),p95:quantile(values,.95)}];}));
 return { runs:rows.length, counts, totalCost:total, costPerAccepted:accepted && total !== null ? total/accepted : null, latency };
}
function pair(left,right) {
 const index = rows => { const m=new Map(); for(const r of rows) { if(!r.caseId || m.has(r.caseId)) throw Error('Caso mancante o duplicato'); m.set(r.caseId,r); } return m; };
 const a=index(left), b=index(right); if(a.size!==b.size || [...a.keys()].some(k=>!b.has(k))) throw Error('Casi non appaiati');
 return [...a.keys()].sort().map(caseId=>({caseId,left:a.get(caseId),right:b.get(caseId)}));
}
function bootstrapDifference(pairs, seed = 1, iterations = 1000) {
 if (!Array.isArray(pairs) || !pairs.length || !Number.isInteger(seed) || !Number.isInteger(iterations) || iterations < 1 || pairs.some(p => !Number.isFinite(p.left) || !Number.isFinite(p.right))) throw Error('Campione appaiato non valido');
 let state = seed >>> 0; const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
 const draws = []; for (let i=0;i<iterations;i++) { let sum=0; for(let j=0;j<pairs.length;j++) { const p=pairs[Math.floor(random()*pairs.length)]; sum += p.right-p.left; } draws.push(sum/pairs.length); }
 return { n:pairs.length, seed, iterations, difference:pairs.reduce((s,p)=>s+p.right-p.left,0)/pairs.length, low:quantile(draws,.025), high:quantile(draws,.975) };
}
function promotionDecision() { return { allowed:false, code:'FV_PROMOTION_NOT_APPROVED' }; }
module.exports={summarize,pair,bootstrapDifference,promotionDecision};

// Schema separato: null indica una misura non disponibile, mai zero implicito.
const RESOURCE_FIELDS = Object.freeze(['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'cpuMs', 'providerCost', 'totalCost']);
function summarizeResources(rows) {
 if (!Array.isArray(rows) || rows.some(r => !r || !outcomes.has(r.outcome) || !['cold', 'warm'].includes(r.temperature) || RESOURCE_FIELDS.some(k => r[k] !== null && (!Number.isFinite(r[k]) || r[k] < 0)) || (r.ms !== null && (!Number.isFinite(r.ms) || r.ms < 0)))) throw Error('Misure incomplete o non valide');
 const counts = Object.fromEntries([...outcomes].map(k => [k, rows.filter(r => r.outcome === k).length]));
 const totals = Object.fromEntries(RESOURCE_FIELDS.map(k => [k, rows.length && rows.every(r => r[k] !== null) ? rows.reduce((a, r) => a + r[k], 0) : null]));
 const latency = Object.fromEntries(['cold', 'warm'].map(temperature => {
  const eligible = rows.filter(r => r.temperature === temperature), values = eligible.filter(r => r.ms !== null).map(r => r.ms);
  return [temperature, { runs: eligible.length, n: values.length, p50: quantile(values, .5), p95: quantile(values, .95) }];
 }));
 return { runs: rows.length, counts, totals, costPerAccepted: counts.accepted && totals.totalCost !== null ? totals.totalCost / counts.accepted : null, latency };
}
function bootstrapByFamily(pairs, seed = 1, iterations = 1000) {
 if (!Array.isArray(pairs) || !pairs.length || pairs.some(p => !p || typeof p.family !== 'string' || !p.family || typeof p.caseId !== 'string' || !p.caseId) || new Set(pairs.map(p => JSON.stringify([p.family, p.caseId]))).size !== pairs.length) throw Error('Casi per famiglia non validi');
 const families = [...new Set(pairs.map(p => p.family))].sort();
 return Object.fromEntries(families.map(family => [family, bootstrapDifference(pairs.filter(p => p.family === family), seed, iterations)]));
}
module.exports.summarizeResources = summarizeResources;
module.exports.bootstrapByFamily = bootstrapByFamily;
