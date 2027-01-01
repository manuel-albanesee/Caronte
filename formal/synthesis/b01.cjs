'use strict';
// Adattamento vincolato a tre fonti identificate; non costituisce una nuova approvazione.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { checkModel } = require('./obligations.cjs');
const root = path.resolve(__dirname, '../..');
const hashes = Object.freeze({
  extract:'0829967db774b670dbd17b007e5d5a70e03d9472b97a3cab91b204ba7f232e19',
  plan:'fadd641a6a29f39306592e10224ef45d89849cf17f92a4127875f54e417d4416',
  scope:'52834fde96ca8579e2c07e5d1fbc0fc2b9898154a97fdff031bcfb52d78348a9',
  snapshot:'a93e31892945a2da7055e528e0c75554fb14cb590ee0f4214cd118c6e0b11e6f',
});
const paths = {extract:path.join(__dirname,'b01-source.json'),scope:path.join(__dirname,'scope.json'),snapshot:path.join(root,'evidence/F01.02.04/snapshot.json')};
function sources(overrides = {}) {
  const data = {};
  for (const key of ['extract','scope','snapshot', ...(overrides.plan ? ['plan'] : [])]) {
    const bytes = fs.readFileSync(overrides[key] || paths[key]);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== hashes[key]) throw Object.assign(Error(`Fonte ${key} modificata o versione non riconosciuta`), {code:'FV_B01_SOURCE'});
    data[key] = bytes.toString('utf8');
  }
  const scope = JSON.parse(data.scope), snapshot = JSON.parse(data.snapshot), extract = JSON.parse(data.extract);
  const expected = '| B01 | Nuovo ID, reserve, dati validi. L’ammissione equivale a stato attivo e C + R + q ≤ L | Equivalenza in entrambe le direzioni, inclusa la soglia |';
  if (extract.version !== 1 || extract.source_sha256 !== hashes.plan || extract.source_line !== 92 || extract.clause !== expected || (data.plan && data.plan.split(/\r?\n/)[91] !== expected) || scope.expected !== 'suspended se sospeso; altrimenti denied se consumed + reserved + quota > limit, accepted negli altri casi' || snapshot.resolution !== 'inclusive' || snapshot.clause.original !== scope.expected) throw Object.assign(Error('Fonti B01 incoerenti'),{code:'FV_B01_SOURCE'});
  return hashes;
}
const v = name=>({op:'var',name}), n = value=>({op:'nat',value}), b = value=>({op:'bool',value});
const op = (op,left,right)=>({op,left,right});
const and = (a,b)=>op('and',a,b), not = a=>op('implies',a,b(false));
function buildModel(overrides) {
  sources(overrides);
  const sumCR=op('add',v('consumed'),v('reserved'));
  const sum=op('add',sumCR,v('quota'));
  const active=not(v('suspended'));
  const fits=op('le',sum,v('limit'));
  const admitted=and(active,fits);
  const denied=and(active,not(fits));
  const suspended=v('suspended');
  return {
    inputs:['consumed','reserved','quota','limit'].map(name=>({name,type:'nat'})).concat([{name:'suspended',type:'bool'}]),
    state:[], outputs:[{name:'decision',type:'nat'}],
    domain:and(op('le',sumCR,n(Number.MAX_SAFE_INTEGER)),op('le',sum,n(Number.MAX_SAFE_INTEGER))),
    initial:b(true),
    guards:[{name:'suspended',expr:suspended},{name:'denied',expr:denied},{name:'accepted',expr:admitted}],
    admission:admitted, rejection:not(admitted),
    relation:and(and(op('implies',suspended,op('eq',v('decision'),n(0))),op('implies',denied,op('eq',v('decision'),n(1)))),op('implies',admitted,op('eq',v('decision'),n(2)))),
    unique:true,
  };
}
function verifyB01(overrides) { return checkModel(buildModel(overrides)); }
module.exports = {buildModel,verifyB01,sources,hashes};
