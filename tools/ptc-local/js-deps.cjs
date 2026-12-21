'use strict';
// Tokenizzatore JavaScript lineare (PTC v3, fase 06) per symbol_refs e dependency_scan.
// Nessun eval, Function o require dei file analizzati: il testo e' solo un dato.
// Linguaggi: JavaScript, CommonJS, ESM su .js .cjs .mjs.
// Euristica regex/divisione: '/' apre una regex solo se il token significativo precedente non e' un
// identificatore (tranne le parole chiave che precedono un'espressione), un numero, una stringa, un
// template, ')' o ']'. Dopo '}' si assume una regex (fine blocco): una divisione dopo '}' e' un limite noto.
// Template: i token dentro ${...} sono codice; il template con sostituzioni diventa un token 'tpl'.
const path = require('node:path');

const LANGUAGES = ['javascript', 'commonjs', 'esm'];
const EXTENSIONS = new Set(['.js', '.cjs', '.mjs']);
const isSupported = (file) => EXTENSIONS.has(path.extname(file).toLowerCase());

const BEFORE_EXPR = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const ID_START = /[A-Za-z_$\u0080-￿]/;
const ID_PART = /[A-Za-z0-9_$\u0080-￿]/;
const NUM_PART = /[0-9A-Za-z_.]/;
const DIGIT = /[0-9]/;

// ---------- stato ----------
function newState(src) { return { src, i: 0, line: 1, out: [], braces: [] }; }

function adv(s, j) {
  for (let k = s.i; k < j; k += 1) if (s.src.charCodeAt(k) === 10) s.line += 1;
  s.i = j;
}

function emit(s, t, v) {
  const tok = { t, v, line: s.line };
  s.out.push(tok);
  return tok;
}

function scanWhile(src, j, re) {
  while (j < src.length && re.test(src[j])) j += 1;
  return j;
}

// ---------- lettori ----------
function readIdent(s) {
  const j = scanWhile(s.src, s.i, ID_PART);
  emit(s, 'id', s.src.slice(s.i, j));
  adv(s, j);
}

function readNumber(s) {
  const j = scanWhile(s.src, s.i, NUM_PART);
  emit(s, 'num', s.src.slice(s.i, j));
  adv(s, j);
}

function readPunct(s) {
  emit(s, 'p', s.src[s.i]);
  adv(s, s.i + 1);
}

// Fine di una stringa: {v, j}. Si ferma a capo (stringa non chiusa) salvo continuazione con backslash.
function stringEnd(src, i) {
  const q = src[i];
  let j = i + 1, v = '';
  while (j < src.length && src[j] !== '\n') {
    if (src[j] === '\\') { v += src[j + 1] || ''; j += 2; continue; }
    if (src[j] === q) return { v, j: j + 1 };
    v += src[j];
    j += 1;
  }
  return { v, j };
}

function readString(s) {
  const e = stringEnd(s.src, s.i);
  emit(s, 'str', e.v);
  adv(s, e.j);
}

// Un pezzo di template: termina a '`' oppure apre una sostituzione ${ (token diventa 'tpl').
function templateChunk(s, tok) {
  const { src } = s;
  let j = s.i;
  while (j < src.length) {
    if (src[j] === '\\') { tok.v += src[j + 1] || ''; j += 2; continue; }
    if (src[j] === '`') return adv(s, j + 1);
    if (src[j] === '$' && src[j + 1] === '{') {
      tok.t = 'tpl';
      s.braces.push({ tpl: tok });
      return adv(s, j + 2);
    }
    tok.v += src[j];
    j += 1;
  }
  return adv(s, j);
}

function readBacktick(s) {
  const tok = emit(s, 'str', '');
  adv(s, s.i + 1);
  templateChunk(s, tok);
}

function readOpenBrace(s) {
  s.braces.push({});
  readPunct(s);
}

function readCloseBrace(s) {
  const top = s.braces.pop();
  if (top && top.tpl) {
    adv(s, s.i + 1);
    return templateChunk(s, top.tpl);
  }
  return readPunct(s);
}

// ---------- commenti e regex ----------
function readLineComment(s) {
  const j = s.src.indexOf('\n', s.i);
  adv(s, j < 0 ? s.src.length : j);
}

function readBlockComment(s) {
  const j = s.src.indexOf('*/', s.i + 2);
  adv(s, j < 0 ? s.src.length : j + 2);
}

function regexAllowed(s) {
  const prev = s.out[s.out.length - 1];
  if (!prev) return true;
  if (prev.t === 'id') return BEFORE_EXPR.has(prev.v);
  if (prev.t === 'p') return prev.v !== ')' && prev.v !== ']';
  return false;
}

// Fine di una regex letterale (flag inclusi) oppure -1 se la riga termina prima della chiusura.
function regexEnd(src, i) {
  let j = i + 1, inClass = false;
  while (j < src.length && src[j] !== '\n') {
    const c = src[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '/' && !inClass) return scanWhile(src, j + 1, ID_PART);
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    j += 1;
  }
  return -1;
}

function readSlash(s) {
  const next = s.src[s.i + 1];
  if (next === '/') return readLineComment(s);
  if (next === '*') return readBlockComment(s);
  const end = regexAllowed(s) ? regexEnd(s.src, s.i) : -1;
  if (end < 0) return readPunct(s);
  emit(s, 're', '');
  return adv(s, end);
}

// ---------- tabella di stati ----------
const SKIP = (s) => adv(s, s.i + 1);
const HANDLERS = {
  ' ': SKIP, '\t': SKIP, '\n': SKIP, '\r': SKIP,
  '"': readString, '\'': readString, '`': readBacktick,
  '/': readSlash, '{': readOpenBrace, '}': readCloseBrace,
};

function handlerFor(c) {
  if (HANDLERS[c]) return HANDLERS[c];
  if (ID_START.test(c)) return readIdent;
  return DIGIT.test(c) ? readNumber : readPunct;
}

function tokenize(src) {
  const s = newState(src);
  while (s.i < src.length) handlerFor(src[s.i])(s);
  return s.out;
}

// ---------- estrazione delle dipendenze ----------
const isP = (t, v) => Boolean(t) && t.t === 'p' && t.v === v;
const isId = (t, v) => Boolean(t) && t.t === 'id' && t.v === v;
const isLiteral = (t) => Boolean(t) && t.t === 'str';

// require('x') / import('x'): letterale se l'argomento e' una stringa seguita da ')'.
function callDep(tokens, i, kind) {
  const arg = tokens[i + 2], tok = tokens[i];
  if (isLiteral(arg) && isP(tokens[i + 3], ')')) return { kind, spec: arg.v, line: tok.line };
  return { kind, spec: null, line: tok.line };
}

// Cerca "from 'x'" da j: si ferma a ';' o dopo 400 token.
function findFrom(tokens, j) {
  for (let k = j, n = 0; k < tokens.length && n < 400; k += 1, n += 1) {
    if (isP(tokens[k], ';')) return null;
    if (isId(tokens[k], 'from') && isLiteral(tokens[k + 1])) return tokens[k + 1].v;
  }
  return null;
}

function importDep(tokens, i) {
  const next = tokens[i + 1], line = tokens[i].line;
  if (isP(next, '(')) return callDep(tokens, i, 'dynamic');
  if (isP(next, '.')) return null;
  if (isLiteral(next)) return { kind: 'static', spec: next.v, line };
  const spec = findFrom(tokens, i + 1);
  return spec === null ? null : { kind: 'static', spec, line };
}

// Dopo "export" servono '*' o '{': il "from" deve seguire il lato destro.
function exportDep(tokens, i) {
  const next = tokens[i + 1];
  if (!isP(next, '*') && !isP(next, '{')) return null;
  const spec = findFrom(tokens, i + 1);
  return spec === null ? null : { kind: 'static', spec, line: tokens[i].line };
}

function depAt(tokens, i) {
  const tok = tokens[i];
  if (tok.t !== 'id' || isP(tokens[i - 1], '.')) return null;
  if (tok.v === 'require' && isP(tokens[i + 1], '(')) return callDep(tokens, i, 'require');
  if (tok.v === 'import') return importDep(tokens, i);
  return tok.v === 'export' ? exportDep(tokens, i) : null;
}

// [{kind: 'static'|'require'|'dynamic', spec: string|null, line}]; spec null = argomento non letterale.
function extractDeps(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const d = depAt(tokens, i);
    if (d) out.push(d);
  }
  return out;
}

// Token identificatore (codice, accessi a proprieta' inclusi) uguali a name.
const countIdent = (tokens, name) => tokens.reduce((n, t) => n + (t.t === 'id' && t.v === name ? 1 : 0), 0);

// Occorrenze a confine di identificatore nel testo intero.
function countTextual(text, name) {
  const escaped = name.replace(/\$/g, '\\$');
  return (text.match(new RegExp('(?<![A-Za-z0-9_$])' + escaped + '(?![A-Za-z0-9_$])', 'g')) || []).length;
}

// Risoluzione di uno specificatore relativo sull'insieme dei file; null se assente. Nessun package.json exports.
const SUFFIXES = ['', '.js', '.cjs', '.mjs', '/index.js'];
const isRelative = (spec) => spec === '.' || spec === '..' || spec.startsWith('./') || spec.startsWith('../');
function resolveSpec(from, spec, files) {
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  const hit = SUFFIXES.map((x) => joined + x).find((c) => files.has(c));
  return hit === undefined ? null : hit;
}

module.exports = { LANGUAGES, isSupported, tokenize, extractDeps, countIdent, countTextual, resolveSpec, isRelative };
