'use strict';
// Experimental B01 replay. Artifact is trusted executable code, not a sandbox.
const crypto = require('node:crypto');
const vm = require('node:vm');
const { buildModel } = require('./b01.cjs');
const { digestOf } = require('../../.claude/routing/formal/config.cjs');
const names = ['consumed','limit','quota','reserved'];
const max = Number.MAX_SAFE_INTEGER;
const modelPattern = /^sat\s*\(\(v_consumed (\d{1,16})\)\s*\(v_limit (\d{1,16})\)\s*\(v_quota (\d{1,16})\)\s*\(v_reserved (\d{1,16})\)\s*\(v_suspended (true|false)\)\)\s*$/;
function validate(input) {
  if (!input || Object.keys(input).sort().join(',') !== 'consumed,limit,quota,reserved,suspended' || typeof input.suspended !== 'boolean' || names.some(n => !Number.isSafeInteger(input[n]) || input[n] < 0) || names.reduce((s,n) => s + BigInt(input[n]),0n) > BigInt(max)) throw Error('Invalid B01 input');
  return Object.freeze({...input});
}
function decode(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 1024) throw Error('Invalid model size');
  const m = modelPattern.exec(text);
  if (!m) throw Error('Invalid model');
  const input = Object.fromEntries(names.map((n,i)=>[n,Number(m[i+1])]));
  input.suspended = m[5] === 'true';
  return validate(input);
}
function interpret(e, env) {
  switch (e.op) {
    case 'var': return env[e.name];
    case 'nat': case 'bool': return e.value;
    case 'add': return interpret(e.left,env)+interpret(e.right,env);
    case 'le': return interpret(e.left,env)<=interpret(e.right,env);
    case 'lt': return interpret(e.left,env)<interpret(e.right,env);
    case 'eq': return interpret(e.left,env)===interpret(e.right,env);
    case 'and': return interpret(e.left,env)&&interpret(e.right,env);
    case 'implies': return !interpret(e.left,env)||interpret(e.right,env);
    default: throw Error('Unsupported reference operation');
  }
}
function execute(input, artifact, spec = buildModel()) {
  const env = validate(input);
  if (!interpret(spec.domain,env)) throw Error('Outside reference domain');
  const expected = interpret(spec.admission,env);
  const actual = artifact(env);
  if (typeof actual !== 'boolean') throw Error('Invalid artifact result');
  return {expected,actual};
}
// One deterministic greedy pass setting fields to zero; not globally minimal.
function minimize(input, artifact, spec) {
  let best = validate(input);
  for (const n of names) {
    if (!best[n]) continue;
    const next = {...best,[n]:0};
    const r = execute(next,artifact,spec);
    if (r.expected !== r.actual) best = validate(next);
  }
  if (best.suspended) {
    const next = {...best,suspended:false}, r = execute(next,artifact,spec);
    if (r.expected !== r.actual) best = validate(next);
  }
  return best;
}
// Only caller-trusted source: vm supplies isolation of globals, not a security boundary.
function loadArtifact(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 65536) throw Error('Invalid artifact');
  const module = {exports:{}};
  new vm.Script(bytes.toString('utf8'), {filename:'candidate.cjs'}).runInNewContext({module}, {timeout:1000});
  if (typeof module.exports !== 'function') throw Error('Invalid artifact');
  return Object.freeze({run:module.exports, sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
}
function createReplayStore() {
  const regressions = new Map(), review = [];
  return {
    ingest(model, artifact) {
      const spec = buildModel(), specificationDigest = digestOf(spec);
      if (!artifact || typeof artifact.run !== 'function' || !/^[a-f0-9]{64}$/.test(artifact.sha256)) throw Error('Invalid artifact');
      const artifactDigest = artifact.sha256;
      let input, result;
      try { input = decode(model); result = execute(input,artifact.run,spec); }
      catch { review.push({reason:'invalid-or-unreplayable',specificationDigest,artifactDigest}); return {status:'spurious'}; }
      if (result.expected === result.actual) { review.push({reason:'no-concrete-disagreement',input,specificationDigest,artifactDigest}); return {status:'spurious'}; }
      input = minimize(input,artifact.run,spec); result = execute(input,artifact.run,spec);
      const key = digestOf({specificationDigest,input});
      const duplicate = regressions.has(key);
      if (!duplicate) regressions.set(key,{specificationDigest,input,expected:result.expected});
      return {status:'counterexample',input,...result,key,duplicate,artifactDigest};
    },
    regressions: () => structuredClone([...regressions.values()]),
    review: () => structuredClone(review),
  };
}
module.exports = {decode,validate,interpret,execute,minimize,loadArtifact,createReplayStore};
