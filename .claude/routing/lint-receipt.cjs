'use strict';
// Controllo della chiave `lint` della ricevuta di qualita'. Non richiede nulla da tools/.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const LINT_EXT = /\.[cm]?[jt]sx?$/i;
const EXCEPTIONS = '.caronte/lint/eslint-exceptions.json';
const MIN_REASON = 20;
const NO_FILES = 'nessun file JS/TS';
const MISSING_TOOL = 'strumento mancante';
const INSTALL = 'esegui node tools/static-analysis/lint-tools.cjs install';
const SHAPE = 'lint non valido: servono analyzer, tool, rulesSha256, command, exit, base, files, new, old, excepted, log, logSha256';
const LOG_KEYS = ['analyzer', 'tool', 'rulesSha256', 'base', 'files', 'new', 'old', 'fixed', 'excepted'];
const SCRIPT = path.join(__dirname, '..', '..', 'tools', 'static-analysis', 'lint.cjs');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const toPosix = (p) => String(p).replace(/\\/g, '/');
const jsOutputs = (outputs) => outputs.map(toPosix).filter((o) => LINT_EXT.test(o));
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');

function needsLint({ quality, review, outputs }) {
  return quality.version === 2 && isObj(review) && review.lintRequired === true && jsOutputs(outputs).length > 0;
}

function missingReasons(ctx) {
  return needsLint(ctx) ? ['lint mancante: rigenera la ricevuta'] : [];
}

function skippedReasons(lint, outputs) {
  if (lint.skipped === MISSING_TOOL) return [`lint non eseguito: ${MISSING_TOOL}; ${INSTALL}`];
  if (lint.skipped !== NO_FILES) return [`lint.skipped non valido: ${lint.skipped}`];
  return jsOutputs(outputs).length ? ['lint saltato ma il piano contiene file JS/TS: rigenera la ricevuta'] : [];
}

function shapeReasons(lint) {
  const lists = ['files', 'new', 'old', 'excepted'].every((k) => Array.isArray(lint[k]));
  const strs = ['analyzer', 'tool', 'rulesSha256', 'command', 'base', 'log', 'logSha256'].every((k) => isStr(lint[k]));
  return lists && strs && Number.isInteger(lint.exit) ? [] : [SHAPE];
}

let cachedExpected;

function expectedOf(opts = {}) {
  if (opts.expected) return opts.expected;
  if (cachedExpected !== undefined) return cachedExpected;
  if (!fs.existsSync(SCRIPT)) return { missing: true };
  const res = spawnSync(process.execPath, [SCRIPT, 'expected'], { encoding: 'utf8', timeout: 60000 });
  try {
    cachedExpected = res.status === 0 ? JSON.parse(res.stdout) : null;
  } catch {
    cachedExpected = null;
  }
  return cachedExpected;
}

function rulesReasons(lint, review, opts) {
  const exp = expectedOf(opts);
  if (exp && exp.missing) return ['lint: tools/static-analysis assente: aggiorna il kit Caronte'];
  if (!exp) return ['lint: regole attese non leggibili: aggiorna il kit Caronte'];
  if (!(String(review.reviewedAt) >= exp.since)) return [];
  const same = lint.tool === exp.tool && lint.rulesSha256 === exp.rulesSha256;
  return same ? [] : ['lint: regole o versione diverse da quelle attese: rigenera la ricevuta'];
}

const baseReasons = (lint, review) => (lint.base === review.baseCommit ? [] : ['lint: base diversa da review.json: rigenera la ricevuta']);

function parseLog(buf) {
  try {
    const data = JSON.parse(buf.toString('utf8'));
    return isObj(data) ? data : null;
  } catch {
    return null;
  }
}

const sameKey = (lint, data, k) => !(k in lint) || JSON.stringify(lint[k]) === JSON.stringify(data[k]);
const sameAsLog = (lint, data) => LOG_KEYS.every((k) => sameKey(lint, data, k));

// Restituisce { reasons, data }: data e' il log analizzato, solo se coerente con la ricevuta.
function logReasons(ctx, lint, deps) {
  const buf = deps.readOpt(path.resolve(ctx.root, lint.log));
  const reasons = deps.logReason('lint', buf, lint.logSha256);
  if (reasons.length) return { reasons, data: null };
  const data = parseLog(buf);
  if (data && sameAsLog(lint, data)) return { reasons: [], data };
  return { reasons: ['lint: log diverso dalla ricevuta: rigenera la ricevuta'], data: null };
}

function textReasons(ctx, data) {
  const texts = isObj(data.texts) ? data.texts : {};
  return jsOutputs(ctx.outputs).filter((rel) => {
    const buf = ctx.readOpt(path.resolve(ctx.root, rel));
    return buf === null || texts[rel] !== sha(buf.toString('utf8'));
  }).map((rel) => `lint: ${rel} cambiato dopo l'analisi: rigenera la ricevuta`);
}

function coverageReasons(lint, outputs) {
  const seen = new Set(lint.files.map(toPosix));
  return jsOutputs(outputs).filter((rel) => !seen.has(rel)).map((rel) => `lint: file del piano non analizzato: ${rel}`);
}

function findingReason(e) {
  if (e.rule === 'fatal') return `lint non eseguito su ${e.path}: ${e.message}`;
  return `lint: nuovo ${e.rule} in ${e.path}:${e.line} (${e.id})`;
}

const findingReasons = (lint) => lint.new.map(findingReason);

function exceptionList(root, readOpt) {
  const buf = readOpt(path.resolve(root, EXCEPTIONS));
  const data = buf === null ? null : parseLog(buf) || safeArray(buf);
  const list = Array.isArray(data) ? data : data && data.entries;
  return Array.isArray(list) ? list.filter(isObj) : [];
}

function safeArray(buf) {
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    return null;
  }
}

function exceptionReason(e, listed) {
  const present = listed.some((x) => x.id === e.id && x.rule === e.rule && x.path === e.path);
  if (!present) return [`lint: eccezione assente da ${EXCEPTIONS}: ${e.id}`];
  const valid = isStr(e.reason) && e.reason.trim().length >= MIN_REASON;
  return valid ? [] : [`lint: eccezione senza motivo valido: ${e.id}`];
}

function exceptionReasons(ctx, lint, readOpt) {
  const listed = exceptionList(ctx.root, readOpt);
  return lint.excepted.flatMap((e) => exceptionReason(isObj(e) ? e : {}, listed));
}

function oldReasons(ctx, lint, readOpt) {
  if (!ctx.handoff) return [];
  const rel = ctx.handoff();
  const buf = rel ? readOpt(path.resolve(ctx.root, rel)) : null;
  if (buf === null) return [];
  const text = buf.toString('utf8');
  return lint.old.filter((e) => !text.includes(e.id)).map((e) => `lint: problema vecchio non corretto né citato nell'handoff: ${e.id}`);
}

function fullReasons(ctx, lint, deps) {
  const log = logReasons(ctx, lint, deps);
  return [
    ...baseReasons(lint, ctx.review),
    ...rulesReasons(lint, ctx.review, deps),
    ...log.reasons,
    ...(log.data ? textReasons({ ...ctx, readOpt: deps.readOpt }, log.data) : []),
    ...coverageReasons(lint, ctx.outputs),
    ...findingReasons(lint),
    ...exceptionReasons(ctx, lint, deps.readOpt),
    ...oldReasons(ctx, lint, deps.readOpt),
  ];
}

function lintReasons(ctx, deps) {
  const lint = ctx.quality.lint;
  if (lint === undefined) return missingReasons(ctx);
  if (!isObj(lint)) return ['lint non valido: deve essere un oggetto'];
  if ('skipped' in lint) return skippedReasons(lint, ctx.outputs);
  const shape = shapeReasons(lint);
  return shape.length ? shape : fullReasons(ctx, lint, deps);
}

module.exports = { lintReasons, needsLint, missingReasons, skippedReasons, shapeReasons, expectedOf, rulesReasons, logReasons, textReasons, coverageReasons, findingReasons, exceptionReasons, oldReasons };
