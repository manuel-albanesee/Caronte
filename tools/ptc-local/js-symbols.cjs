'use strict';
// Dichiarazioni di primo livello di un sorgente JavaScript, sopra il tokenizzatore di js-deps. Nessuna scrittura su disco.
const { tokenize } = require('./js-deps.cjs');

const MAX_PARAMS = 80;
const MAX_COMMENT = 160;
const OPEN = new Set(['(', '[', '{']);
const CLOSE = new Set([')', ']', '}']);
const EXPORT_MODS = new Set(['default', 'async', 'function', 'const', 'let', 'var', 'class']);

const isP = (t, v) => Boolean(t) && t.t === 'p' && t.v === v;
const isId = (t) => Boolean(t) && t.t === 'id';
const isIdOf = (t, v) => isId(t) && t.v === v;
const isArrow = (tokens, i) => isP(tokens[i], '=') && isP(tokens[i + 1], '>');

// +1 se apre una parentesi, -1 se la chiude, 0 altrimenti.
function bracketDelta(t) {
  if (t.t !== 'p') return 0;
  if (OPEN.has(t.v)) return 1;
  return CLOSE.has(t.v) ? -1 : 0;
}

// Chiusura della parentesi in i; se manca, l'ultimo token.
function closeOf(tokens, i) {
  let depth = 0;
  for (let j = i; j < tokens.length; j += 1) {
    const d = bracketDelta(tokens[j]);
    depth += d;
    if (d < 0 && depth <= 0) return j;
  }
  return tokens.length - 1;
}

const piece = (t) => (t.t === 'str' ? `'${t.v}'` : String(t.v));

// Token resi senza spazi, salvo tra due non-punteggiatura adiacenti.
function render(toks) {
  return toks.map((t, k) => (k && t.t !== 'p' && toks[k - 1].t !== 'p' ? ' ' : '') + piece(t)).join('');
}

const clip = (s) => (s.length > MAX_PARAMS ? s.slice(0, MAX_PARAMS - 1) + '…' : s);

// Testo dei parametri: `(a, b)` da i, oppure l'identificatore di `x =>`. end e' l'indice dell'ultimo token.
function paramsText(tokens, i) {
  if (!isP(tokens[i], '(')) return { text: String(tokens[i].v), end: i };
  const end = closeOf(tokens, i);
  const closed = bracketDelta(tokens[end]) < 0;
  return { text: clip(render(tokens.slice(i + 1, closed ? end : end + 1))), end };
}

// Fine di un'espressione a profondita' 0: primo ';' o cambio riga.
function exprEnd(tokens, s) {
  const line = (tokens[s] || {}).line;
  let depth = 0;
  for (let j = s; j < tokens.length; j += 1) {
    if (depth === 0 && (tokens[j].line !== line || isP(tokens[j], ';'))) return j - 1;
    depth += bracketDelta(tokens[j]);
  }
  return tokens.length - 1;
}

const bodyEnd = (tokens, k, fallback) => (isP(tokens[k], '{') ? closeOf(tokens, k) : fallback);

// ---------- forme riconosciute ----------
const raw = (name, kind, at, params, end, exp = false) => ({ name, kind, at, params, end, exp });
const hit = (decls, next) => ({ decls, next });

// `function [*] [nome] (...) {...}` con i su 'function'.
function fnShape(tokens, a) {
  let j = a + 1;
  if (isP(tokens[j], '*')) j += 1;
  const name = isId(tokens[j]) ? tokens[j++] : null;
  if (!isP(tokens[j], '(')) return null;
  const p = paramsText(tokens, j);
  return { name, params: p.text, end: bodyEnd(tokens, p.end + 1, p.end) };
}

function arrowValue(tokens, a) {
  if (!isP(tokens[a], '(') && !isId(tokens[a])) return null;
  const p = paramsText(tokens, a);
  if (!isArrow(tokens, p.end + 1)) return null;
  const body = p.end + 3;
  return { kind: 'arrow', params: p.text, end: bodyEnd(tokens, body, exprEnd(tokens, body)) };
}

// Valore funzione o freccia (anche async) che inizia in k.
function functionValue(tokens, k) {
  const a = isIdOf(tokens[k], 'async') ? k + 1 : k;
  if (!isIdOf(tokens[a], 'function')) return arrowValue(tokens, a);
  const f = fnShape(tokens, a);
  return f && { kind: 'function', params: f.params, end: f.end };
}

function fnAt(tokens, i, at = i) {
  const f = fnShape(tokens, i);
  return f && f.name ? hit([raw(f.name.v, 'function', at, f.params, f.end)], f.end) : null;
}

const asyncAt = (tokens, i) => (isIdOf(tokens[i + 1], 'function') ? fnAt(tokens, i + 1, i) : null);

function classAt(tokens, i) {
  if (!isId(tokens[i + 1])) return null;
  const open = tokens.findIndex((t, k) => k > i && isP(t, '{'));
  const end = open === -1 ? tokens.length - 1 : closeOf(tokens, open);
  return hit([raw(tokens[i + 1].v, 'class', i, '', end)], end);
}

function varAt(tokens, i) {
  if (!isId(tokens[i + 1]) || !isP(tokens[i + 2], '=')) return null;
  const v = functionValue(tokens, i + 3);
  return v && hit([raw(tokens[i + 1].v, v.kind, i, v.params, v.end)], v.end);
}

// ---------- oggetti e export ----------
// Indice (escluso) della fine di una voce `k..`: la virgola a profondita' 0 o la chiusura.
function entryEnd(tokens, k, close) {
  let j = k;
  while (j < close && !isP(tokens[j], ',')) j = bracketDelta(tokens[j]) > 0 ? closeOf(tokens, j) + 1 : j + 1;
  return j;
}

// Voci [inizio, fine) dell'oggetto aperto in `open`.
function entriesOf(tokens, open) {
  const close = closeOf(tokens, open);
  const out = [];
  for (let k = open + 1; k < close;) {
    const e = entryEnd(tokens, k, close);
    out.push([k, e]);
    k = e + 1;
  }
  return out;
}

// Metodo `m(x) {}` o coppia `n: funzione|freccia` di una voce; sempre esportato.
function memberAt(tokens, k) {
  const n = isIdOf(tokens[k], 'async') && isId(tokens[k + 1]) ? k + 1 : k;
  if (!isId(tokens[n])) return null;
  if (isP(tokens[n + 1], '(')) {
    const p = paramsText(tokens, n + 1);
    return raw(tokens[n].v, 'method', k, p.text, bodyEnd(tokens, p.end + 1, p.end), true);
  }
  const v = isP(tokens[n + 1], ':') ? functionValue(tokens, n + 2) : null;
  return v && raw(tokens[n].v, 'method', k, v.params, v.end, true);
}

function isExportsRoot(tokens, i) {
  if (!isIdOf(tokens[i], 'exports')) return false;
  return !isP(tokens[i - 1], '.') || isIdOf(tokens[i - 2], 'module');
}

const exportsObject = (tokens, i) => (isP(tokens[i + 1], '=') && isP(tokens[i + 2], '{') ? i + 2 : null);
const exportsMember = (tokens, i) => (isP(tokens[i + 1], '.') && isId(tokens[i + 2]) ? tokens[i + 2] : null);

function exportsAt(tokens, i) {
  if (!isExportsRoot(tokens, i)) return null;
  const open = exportsObject(tokens, i);
  if (open !== null) {
    return hit(entriesOf(tokens, open).map(([k]) => memberAt(tokens, k)).filter(Boolean), closeOf(tokens, open));
  }
  const name = exportsMember(tokens, i);
  const v = name && isP(tokens[i + 3], '=') ? functionValue(tokens, i + 4) : null;
  return v && hit([raw(name.v, v.kind, i, v.params, v.end)], v.end);
}

// `a` oppure `b` in `a: b`, con tutta la voce ridotta a quei token.
function entryName(tokens, [k, e]) {
  if (e - k === 1 && isId(tokens[k])) return tokens[k].v;
  const pair = e - k === 3 && isId(tokens[k]) && isP(tokens[k + 1], ':') && isId(tokens[k + 2]);
  return pair ? tokens[k + 2].v : null;
}

function rootNames(tokens, i, names) {
  const open = exportsObject(tokens, i);
  if (open !== null) {
    entriesOf(tokens, open).map((e) => entryName(tokens, e)).filter(Boolean).forEach((n) => names.add(n));
    return;
  }
  const member = exportsMember(tokens, i);
  if (member) names.add(member.v);
}

// Nome dichiarato da `export [default] [async] function|const|let|var|class [*] N`.
function exportedDeclName(tokens, i) {
  let j = i + 1;
  while (isId(tokens[j]) && EXPORT_MODS.has(tokens[j].v)) j += 1;
  if (j > i + 1 && isP(tokens[j], '*')) j += 1;
  return j > i + 1 && isId(tokens[j]) ? tokens[j].v : null;
}

function moduleNames(tokens, i, names) {
  if (isP(tokens[i + 1], '{')) {
    entriesOf(tokens, i + 1).filter(([k]) => isId(tokens[k])).forEach(([k]) => names.add(tokens[k].v));
    return;
  }
  const name = exportedDeclName(tokens, i);
  if (name) names.add(name);
}

// Nomi esportati: module.exports = {...}, module.exports.N, exports.N, export {...}, export <dichiarazione>.
function exportedNames(tokens) {
  const names = new Set();
  tokens.forEach((t, i) => {
    if (isExportsRoot(tokens, i)) rootNames(tokens, i, names);
    else if (isIdOf(t, 'export')) moduleNames(tokens, i, names);
  });
  return names;
}

// ---------- API ----------
const RECOGNIZERS = new Map([
  ['function', fnAt], ['async', asyncAt], ['class', classAt], ['exports', exportsAt],
  ['const', varAt], ['let', varAt], ['var', varAt],
]);

function declAt(tokens, i) {
  const rec = isId(tokens[i]) && RECOGNIZERS.get(tokens[i].v);
  return rec ? rec(tokens, i) : null;
}

const finish = (tokens, d, exported) => ({
  name: d.name,
  kind: d.kind,
  line: tokens[d.at].line,
  endLine: tokens[d.end].line,
  params: d.params,
  exported: d.exp || exported.has(d.name),
});

// Dichiarazioni a profondita' di parentesi 0: [{name, kind, line, endLine, params, exported}].
function declarationsOf(src) {
  const tokens = tokenize(src.replace(/^\uFEFF/, ''));
  const exported = exportedNames(tokens);
  const out = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const h = depth === 0 ? declAt(tokens, i) : null;
    if (h) {
      out.push(...h.decls.map((d) => finish(tokens, d, exported)));
      i = Math.max(i, h.next);
    } else {
      depth = Math.max(0, depth + bracketDelta(tokens[i]));
    }
  }
  return out;
}

const isCommentLine = (s) => /^\s*(\/\/|\/\*|\*)/.test(s);
const stripMarkers = (s) => s.replace(/^\s*(?:\/\/+|\/\*+|\*+\/?)/, '').replace(/\*+\/\s*$/, '').trim();

// Commento contiguo sopra la riga `line` (base 1): marcatori tolti, unito con uno spazio, 160 caratteri al massimo.
function commentAbove(lines, line) {
  const parts = [];
  for (let k = line - 2; k >= 0 && isCommentLine(lines[k]); k -= 1) parts.unshift(stripMarkers(lines[k]));
  return parts.filter(Boolean).join(' ').slice(0, MAX_COMMENT);
}

module.exports = { declarationsOf, exportedNames, commentAbove, paramsText, closeOf };
