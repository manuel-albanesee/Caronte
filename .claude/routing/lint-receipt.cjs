'use strict';
// Controllo delle chiavi `lint` (ESLint), `lintPython` (Ruff) e `lintJava` (SpotBugs) della ricevuta di qualita'. Non richiede nulla da tools/.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const MIN_REASON = 20;
const MISSING_TOOL = 'strumento mancante';
const SHAPE = 'servono analyzer, tool, rulesSha256, command, exit, base, files, new, old, excepted, log, logSha256';
const LOG_KEYS = ['analyzer', 'tool', 'rulesSha256', 'base', 'files', 'new', 'old', 'fixed', 'excepted'];
const SCRIPT = path.join(__dirname, '..', '..', 'tools', 'static-analysis', 'lint.cjs');

const ESLINT = {
  key: 'lint', id: 'eslint', ext: /\.[cm]?[jt]sx?$/i, exceptions: '.caronte/lint/eslint-exceptions.json', noFiles: 'nessun file JS/TS',
  install: 'esegui node tools/static-analysis/lint-tools.cjs install', expectedArgs: ['expected'], depKey: 'expected',
};
const RUFF = {
  key: 'lintPython', id: 'ruff', ext: /\.py$/i, exceptions: '.caronte/lint/ruff-exceptions.json', noFiles: 'nessun file Python',
  install: 'esegui node tools/static-analysis/lint-tools.cjs install ruff', expectedArgs: ['expected', 'ruff'], depKey: 'expectedPython',
};
const SPOTBUGS = {
  key: 'lintJava', id: 'spotbugs', ext: /\.java$/i, exceptions: '.caronte/lint/spotbugs-exceptions.json', noFiles: 'nessun file Java',
  install: 'esegui node tools/static-analysis/lint-tools.cjs install spotbugs', expectedArgs: ['expected', 'spotbugs'], depKey: 'expectedJava',
};
const ENTRIES = [ESLINT, RUFF, SPOTBUGS];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const toPosix = (p) => String(p).replace(/\\/g, '/');
const jsOutputs = (outputs, e = ESLINT) => outputs.map(toPosix).filter((o) => e.ext.test(o));
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const kindOf = (e) => e.noFiles.replace('nessun file ', '');

function needsLint({ quality, review, outputs }, e = ESLINT) {
  return quality.version === 2 && isObj(review) && review.lintRequired === true && jsOutputs(outputs, e).length > 0;
}

function missingReasons(ctx, e = ESLINT) {
  return needsLint(ctx, e) ? [`${e.key} mancante: rigenera la ricevuta`] : [];
}

function skippedReasons(lint, outputs, e = ESLINT) {
  if (lint.skipped === MISSING_TOOL) return [`${e.key} non eseguito: ${MISSING_TOOL}; ${e.install}`];
  if (lint.skipped !== e.noFiles) return [`${e.key}.skipped non valido: ${lint.skipped}`];
  return jsOutputs(outputs, e).length ? [`${e.key} saltato ma il piano contiene file ${kindOf(e)}: rigenera la ricevuta`] : [];
}

function shapeReasons(lint, e = ESLINT) {
  const lists = ['files', 'new', 'old', 'excepted'].every((k) => Array.isArray(lint[k]));
  const strs = ['analyzer', 'tool', 'rulesSha256', 'command', 'base', 'log', 'logSha256'].every((k) => isStr(lint[k]));
  return lists && strs && Number.isInteger(lint.exit) ? [] : [`${e.key} non valido: ${SHAPE}`];
}

const analyzerReasons = (lint, e) => (lint.analyzer === e.id ? [] : [`${e.key}: analizzatore diverso da ${e.id}`]);

const cachedExpected = new Map();

function expectedOf(opts = {}, e = ESLINT) {
  if (opts[e.depKey]) return opts[e.depKey];
  if (cachedExpected.has(e.key)) return cachedExpected.get(e.key);
  if (!fs.existsSync(SCRIPT)) return { missing: true };
  const res = spawnSync(process.execPath, [SCRIPT, ...e.expectedArgs], { encoding: 'utf8', timeout: 60000 });
  let value;
  try {
    value = res.status === 0 ? JSON.parse(res.stdout) : null;
  } catch {
    value = null;
  }
  cachedExpected.set(e.key, value);
  return value;
}

function rulesReasons(lint, review, opts, e = ESLINT) {
  const exp = expectedOf(opts, e);
  if (exp && exp.missing) return [`${e.key}: tools/static-analysis assente: aggiorna il kit Caronte`];
  if (!exp) return [`${e.key}: regole attese non leggibili: aggiorna il kit Caronte`];
  if (!(String(review.reviewedAt) >= exp.since)) return [];
  const same = lint.tool === exp.tool && lint.rulesSha256 === exp.rulesSha256;
  return same ? [] : [`${e.key}: regole o versione diverse da quelle attese: rigenera la ricevuta`];
}

const baseReasons = (lint, review, e) => (lint.base === review.baseCommit ? [] : [`${e.key}: base diversa da review.json: rigenera la ricevuta`]);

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
function logReasons(ctx, lint, deps, e = ESLINT) {
  const buf = deps.readOpt(path.resolve(ctx.root, lint.log));
  const reasons = deps.logReason(e.key, buf, lint.logSha256);
  if (reasons.length) return { reasons, data: null };
  const data = parseLog(buf);
  if (data && sameAsLog(lint, data)) return { reasons: [], data };
  return { reasons: [`${e.key}: log diverso dalla ricevuta: rigenera la ricevuta`], data: null };
}

function textReasons(ctx, data, e = ESLINT) {
  const texts = isObj(data.texts) ? data.texts : {};
  return jsOutputs(ctx.outputs, e).filter((rel) => {
    const buf = ctx.readOpt(path.resolve(ctx.root, rel));
    return buf === null || texts[rel] !== sha(buf.toString('utf8'));
  }).map((rel) => `${e.key}: ${rel} cambiato dopo l'analisi: rigenera la ricevuta`);
}

function coverageReasons(lint, outputs, e = ESLINT) {
  const seen = new Set(lint.files.map(toPosix));
  return jsOutputs(outputs, e).filter((rel) => !seen.has(rel)).map((rel) => `${e.key}: file del piano non analizzato: ${rel}`);
}

function findingReason(f, e) {
  if (f.rule === 'fatal') return `${e.key} non eseguito su ${f.path}: ${f.message}`;
  return `${e.key}: nuovo ${f.rule} in ${f.path}:${f.line} (${f.id})`;
}

const findingReasons = (lint, e = ESLINT) => lint.new.map((f) => findingReason(f, e));

function exceptionList(root, readOpt, e) {
  const buf = readOpt(path.resolve(root, e.exceptions));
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

function exceptionReason(x, listed, e) {
  const present = listed.some((y) => y.id === x.id && y.rule === x.rule && y.path === x.path);
  if (!present) return [`${e.key}: eccezione assente da ${e.exceptions}: ${x.id}`];
  const valid = isStr(x.reason) && x.reason.trim().length >= MIN_REASON;
  return valid ? [] : [`${e.key}: eccezione senza motivo valido: ${x.id}`];
}

function exceptionReasons(ctx, lint, readOpt, e = ESLINT) {
  const listed = exceptionList(ctx.root, readOpt, e);
  return lint.excepted.flatMap((value) => {
    const x = isObj(value) ? value : {};
    const reasons = exceptionReason(x, listed, e);
    const pin = listed.find(y => y.id === x.id && y.rule === x.rule && y.path === x.path);
    if (pin && pin.sha256 !== undefined) {
      const buf = readOpt(path.resolve(ctx.root, x.path));
      if (typeof pin.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(pin.sha256) || buf === null || sha(buf) !== pin.sha256) {
        reasons.push(`${e.key}: impronta eccezione non valida: ${x.id}`);
      }
    }
    return reasons;
  });
}

const uniqueById = (list) => list.filter((o, i) => list.findIndex((x) => x.id === o.id) === i);

function oldReasons(ctx, lint, readOpt, e = ESLINT) {
  if (!ctx.handoff) return [];
  const rel = ctx.handoff();
  const buf = rel ? readOpt(path.resolve(ctx.root, rel)) : null;
  if (buf === null) return [];
  const text = buf.toString('utf8');
  const missing = lint.old.filter((o) => !text.includes(o.id));
  // Due voci vecchie con lo stesso id danno un solo motivo.
  return uniqueById(missing).map((o) => `${e.key}: problema vecchio non corretto né citato nell'handoff: ${o.id}`);
}

function fullReasons(ctx, lint, deps, e) {
  const log = logReasons(ctx, lint, deps, e);
  return [
    ...analyzerReasons(lint, e),
    ...baseReasons(lint, ctx.review, e),
    ...rulesReasons(lint, ctx.review, deps, e),
    ...log.reasons,
    ...(log.data ? textReasons({ ...ctx, readOpt: deps.readOpt }, log.data, e) : []),
    ...coverageReasons(lint, ctx.outputs, e),
    ...findingReasons(lint, e),
    ...exceptionReasons(ctx, lint, deps.readOpt, e),
    ...oldReasons(ctx, lint, deps.readOpt, e),
  ];
}

function entryReasons(ctx, deps, e) {
  const lint = ctx.quality[e.key];
  if (lint === undefined) return missingReasons(ctx, e);
  if (!isObj(lint)) return [`${e.key} non valido: deve essere un oggetto`];
  if ('skipped' in lint) return skippedReasons(lint, ctx.outputs, e);
  const shape = shapeReasons(lint, e);
  return shape.length ? shape : fullReasons(ctx, lint, deps, e);
}

const lintReasons = (ctx, deps) => ENTRIES.flatMap((e) => entryReasons(ctx, deps, e));

module.exports = { lintReasons, needsLint, missingReasons, skippedReasons, shapeReasons, expectedOf, rulesReasons, logReasons, textReasons, coverageReasons, findingReasons, exceptionReasons, oldReasons };
