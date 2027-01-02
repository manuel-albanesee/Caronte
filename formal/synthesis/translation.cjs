'use strict';
// Parser indipendente e chiuso per un singolo formato CommonJS: non esegue il testo.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { checkReservation } = require('./reservation-check.cjs');
const { evaluate } = require('./core.cjs');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const LIMIT = 4096;
const vars = ['consumed', 'reserved', 'quota', 'limit'];
const variable = name => ({op:'var', name});
const add = (left, right) => ({op:'add', left, right});
function parse(source) {
  if (typeof source !== 'string' || Buffer.byteLength(source) > LIMIT || !/^[\x09\x0a\x0d\x20-\x7e]*$/.test(source)) return null;
  const tokens = source.match(/=>|<=|[A-Za-z_$][A-Za-z0-9_$]*|[().,=+;<]|\s+|./g) || [];
  const parts = tokens.filter(token => !/^\s+$/.test(token));
  const prefix = ['module','.','exports','=','(',...vars.flatMap((name, i) => i ? [',',name] : [name]),')','=>','consumed','+','reserved','+','quota'];
  const expected = [...prefix, '<=', 'limit', ';'];
  if (parts.length !== expected.length) return null;
  for (let i=0;i<parts.length;i++) {
    if (i === prefix.length) { if (!['<','<='].includes(parts[i])) return null; }
    else if (parts[i] !== expected[i]) return null;
  }
  const op = parts[prefix.length] === '<' ? 'lt' : 'le';
  return { op, ast: {op,left:add(add(variable('consumed'),variable('reserved')),variable('quota')),right:variable('limit')} };
}
function checkArtifact(file, options = {}) {
  const bytes = fs.readFileSync(file);
  const sourceDigest = hash(bytes);
  if (bytes.length > LIMIT) return { status:'unsupported', sourceDigest, reason:'artifact-too-large' };
  // Retain the checked bytes in the diagnostic report, including rejected artifacts.
  const artifact = bytes.toString('base64');
  const parsed = parse(bytes.toString('utf8'));
  if (!parsed) return { status:'unsupported', sourceDigest, artifact, reason:'outside-grammar' };
  const verdict = checkReservation({op:parsed.op}, options);
  const relation = {ast:parsed.ast, domain:'integers 0..1000000; consumed + reserved <= limit; all sums exact',
    effect:'only module.exports assignment at load; no effects during expression evaluation',
    errors:'none for primitive inputs in domain; outside domain not modeled'};
  if (verdict.status === 'counterexample') {
    const reference = {...parsed.ast, op:'le'};
    if (evaluate(reference,verdict.input) !== verdict.expected || evaluate(parsed.ast,verdict.input) !== verdict.actual) {
      return {status:'spurious', sourceDigest, artifact, relation};
    }
  }
  return { ...verdict, sourceDigest, artifact, relation };
}
// Check immediately before use; this is not an atomic execution or a security boundary.
function isCurrent(file, report) {
  if (!report || report.status !== 'equivalent-in-domain' || !/^[a-f0-9]{64}$/.test(report.sourceDigest || '')) return false;
  try { return hash(fs.readFileSync(file)) === report.sourceDigest; } catch { return false; }
}
// The closure captures the parsed, checked bytes; later disk changes cannot alter it.
// This is an experimental interpreter API, not an authenticated report or host attestation.
function bindVerified(file, options = {}) {
  const report = checkArtifact(file, options);
  if (report.status !== 'equivalent-in-domain') throw Error('Artefatto non verificato: ' + report.status);
  const parsed = parse(Buffer.from(report.artifact, 'base64').toString('utf8'));
  if (!parsed) throw Error('Snapshot non valido');
  const tree = parsed.ast;
  return Object.freeze({ sourceDigest: report.sourceDigest, evaluate(input) {
    const result = evaluate(tree, input); // Validates primitive fields without invoking accessors.
    const value = name => Object.getOwnPropertyDescriptor(input, name).value;
    if (value('consumed') + value('reserved') > value('limit')) throw Error('Input fuori dominio');
    return result;
  }});
}
module.exports = { checkArtifact, isCurrent, parse, bindVerified };
