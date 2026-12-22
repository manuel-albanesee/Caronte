'use strict';
// Ricette di testo (P1.2): file_stats, grep_count, multi_grep, file_headers, file_sections, log_summary.
// Ogni ricetta restituisce {data, meta} esatti oppure E_INCOMPLETE (via withCoverage). h e' l'insieme di helper iniettato.
const { forEachFile, readChecked, withCoverage } = require('./grep-reduce.cjs');

const MAX_WORK = 5000000;
const MAX_LIST = 1000; // stesso tetto delle liste v1
const MAX_SECTIONS = 50;

const baseMeta = (unit, r, extra) => ({ unit, complete: true, filesScanned: r.scanned, excluded: r.excluded, truncated: false, ...extra });

// Scansione per file: each(testo, byte, path) restituisce il valore della riga oppure undefined per scartarla.
function perFile(h, st, glob, each) {
  const rows = [];
  const r = forEachFile(h, st, glob, (f, s) => {
    const rd = readChecked(h, st.ctx, s);
    const v = rd ? each(rd, f) : undefined;
    if (v !== undefined) rows.push([f, v]);
  });
  rows.sort((a, b) => h.cmpStr(a[0], b[0]));
  return { rows, r };
}

function fileStats(h, st, args) {
  return withCoverage(st, () => {
    const { rows, r } = perFile(h, st, args.glob, (rd) => ({ bytes: rd.bytes, lines: h.splitLines(rd.text).length, chars: [...rd.text].length }));
    return { data: rows, meta: baseMeta('bytes', r, { units: { bytes: 'bytes', lines: 'lines', chars: 'codePoints' } }) };
  });
}

// Occorrenze: la copia globale della regex avanza anche sulle corrispondenze di lunghezza zero.
const globalOf = (re) => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');

function lineCounter(h, args) {
  const re = h.compileRegex(args.pattern);
  if (args.unit === 'occurrences') {
    const g = globalOf(re);
    return (line) => [...line.matchAll(g)].length;
  }
  return (line) => (re.test(line) ? 1 : 0);
}

function grepCount(h, st, args) {
  return withCoverage(st, () => {
    const one = lineCounter(h, args);
    const { rows, r } = perFile(h, st, args.glob, (rd) => {
      const n = h.splitLines(rd.text).reduce((a, l) => a + one(l), 0);
      return n > 0 ? n : undefined;
    });
    const total = rows.reduce((a, x) => a + x[1], 0);
    const cut = args.limit !== undefined && rows.length > args.limit;
    const data = args.limit === undefined ? rows : rows.slice(0, args.limit);
    const unit = args.unit === 'occurrences' ? 'occurrences' : 'matchingLines';
    return { data, meta: { ...baseMeta(unit, r, { total }), truncated: cut } };
  });
}

const MAX_LINE_TEXT = 300;
// Taglia a 300 caratteri senza spezzare una coppia surrogata.
function clipLine(l) {
  if (l.length <= MAX_LINE_TEXT) return l;
  const code = l.charCodeAt(MAX_LINE_TEXT - 1);
  return l.slice(0, code >= 0xd800 && code <= 0xdbff ? MAX_LINE_TEXT - 1 : MAX_LINE_TEXT);
}

// Righe (numerate da 1) che soddisfano almeno un pattern; cut.n conta quelle tagliate.
function matchedLines(lines, res, cut) {
  const out = [];
  lines.forEach((l, i) => {
    if (!res.some((re) => re.test(l))) return;
    if (l.length > MAX_LINE_TEXT) cut.n += 1;
    out.push([i + 1, clipLine(l)]);
  });
  return out;
}

function grepRow(args, res, lines, cut) {
  if (args.output === 'text') {
    const found = matchedLines(lines, res, cut);
    return found.length > 0 ? found : undefined;
  }
  const counts = res.map((re) => lines.reduce((a, l) => a + (re.test(l) ? 1 : 0), 0));
  return counts.some((c) => c > 0) ? counts : undefined;
}

function multiGrep(h, st, args) {
  return withCoverage(st, () => {
    const res = args.patterns.map((p) => h.compileRegex(p));
    const cut = { n: 0 };
    let work = 0, capped = false;
    const { rows, r } = perFile(h, st, args.glob, (rd) => {
      const lines = h.splitLines(rd.text);
      work += lines.length * res.length;
      if (capped || work > MAX_WORK) {
        if (!capped) h.note(st.ctx, 'work_cap', 1);
        capped = true;
        return undefined;
      }
      return grepRow(args, res, lines, cut);
    });
    if (args.output === 'text') return { data: rows, meta: baseMeta('matchingLines', r, { cutLines: cut.n }) };
    return { data: rows, meta: baseMeta('matchingLinesPerPattern', r) };
  });
}

function fileHeaders(h, st, args) {
  return withCoverage(st, () => {
    const re = args.match === undefined ? null : h.compileRegex(args.match);
    const { rows, r } = perFile(h, st, args.glob, (rd) => {
      const head = h.splitLines(rd.text).slice(0, args.lines);
      return re ? head.filter((l) => re.test(l)) : head;
    });
    // Oltre MAX_LIST righe l'elenco e tagliato e l'esito non e esatto (list_cap).
    if (rows.length > MAX_LIST) h.note(st.ctx, 'list_cap', rows.length - MAX_LIST);
    return { data: rows.slice(0, MAX_LIST), meta: baseMeta('lines', r) };
  });
}

// Sezioni: inizia dopo la riga start e termina prima del prossimo start, alla prima riga end o a fine file.
function closeSection(sec) {
  if (sec.cur) sec.out.push([sec.cur.line, sec.cur.lines]);
  sec.cur = null;
}

// Elabora una riga; ritorna true se la scansione deve fermarsi (mode first).
function sectionStep(sec, line, i, re) {
  if (re.start.test(line)) {
    closeSection(sec);
    if (re.mode === 'first' && sec.out.length > 0) return true;
    sec.cur = { line: i + 2, lines: [] };
    return false;
  }
  if (sec.cur && re.end && re.end.test(line)) {
    closeSection(sec);
    return re.mode === 'first';
  }
  if (sec.cur) sec.cur.lines.push(line);
  return false;
}

function extractSections(lines, startRe, endRe, mode, onCap) {
  const sec = { out: [], cur: null }, re = { start: startRe, end: endRe, mode };
  for (let i = 0; i < lines.length; i += 1) {
    if (sectionStep(sec, lines[i], i, re)) break;
    if (sec.out.length > MAX_SECTIONS) return onCap(), sec.out.slice(0, MAX_SECTIONS);
  }
  closeSection(sec);
  if (sec.out.length > MAX_SECTIONS) return onCap(), sec.out.slice(0, MAX_SECTIONS);
  return sec.out;
}

function fileSections(h, st, args) {
  return withCoverage(st, () => {
    const startRe = h.compileRegex(args.start), endRe = args.end === undefined ? null : h.compileRegex(args.end);
    let sections = [], done = false;
    const r = forEachFile(h, st, args.path, (f, s) => {
      const rd = done ? null : readChecked(h, st.ctx, s);
      done = true;
      if (rd) sections = extractSections(h.splitLines(rd.text), startRe, endRe, args.mode, () => h.note(st.ctx, 'section_cap', 1));
    });
    return { data: { found: sections.length > 0, sections }, meta: baseMeta('lines', r) };
  });
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?/;
const LEVEL = /^\s*[[(]?(TRACE|DEBUG|INFO|NOTICE|WARN|WARNING|ERROR|ERR|FATAL|CRITICAL)\b/i;

// Istante in millisecondi UTC oppure null se la data non esiste.
function validFields([, mo, , hh, mi, ss]) {
  return mo >= 1 && mo <= 12 && hh < 24 && mi < 60 && ss < 60;
}

// Il giorno deve esistere nel mese (Date normalizza i giorni in eccesso).
function validDay([y, mo, d]) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCDate() === d && dt.getUTCMonth() === mo - 1;
}

// Offset del fuso in millisecondi (0 per assente o Z).
function zoneOffsetMs(z) {
  if (!z || z === 'Z') return 0;
  const sign = z[0] === '-' ? -1 : 1, digits = z.slice(1).replace(':', '');
  return sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60000;
}

function isoMillis(m) {
  const f = m.slice(1, 7).map(Number);
  if (!validFields(f) || !validDay(f)) return null;
  const [y, mo, d, hh, mi, ss] = f;
  return Date.UTC(y, mo - 1, d, hh, mi, ss) - zoneOffsetMs(m[7]);
}

// Conta il livello della voce (UNKNOWN se assente).
function countLevel(s, rest) {
  const lv = LEVEL.exec(rest), key = lv ? lv[1].toUpperCase() : 'UNKNOWN';
  s.byLevel[key] = (s.byLevel[key] || 0) + 1;
}

// Aggiorna primo e ultimo istante; i limiti numerici stanno in s.range.
function trackRange(s, m, t) {
  const r = s.range;
  if (r.lo === null || t < r.lo) { r.lo = t; s.first = m[0]; }
  if (r.hi === null || t > r.hi) { r.hi = t; s.last = m[0]; }
}

function logEntry(s, m, line) {
  s.entries += 1;
  countLevel(s, line.slice(m[0].length));
  const t = isoMillis(m);
  if (t === null) s.invalidTimestamp += 1;
  else trackRange(s, m, t);
}

function summarizeLog(lines) {
  const s = { entries: 0, invalidTimestamp: 0, continuationLines: 0, orphanLines: 0, first: null, last: null, byLevel: {} };
  Object.defineProperty(s, 'range', { value: { lo: null, hi: null }, enumerable: false });
  for (const line of lines) {
    const m = ISO.exec(line);
    if (m) logEntry(s, m, line);
    else s[s.entries > 0 ? 'continuationLines' : 'orphanLines'] += 1;
  }
  return s;
}

function logSummary(h, st, args) {
  return withCoverage(st, () => {
    let data = null, done = false;
    const r = forEachFile(h, st, args.path, (f, s) => {
      const rd = done ? null : readChecked(h, st.ctx, s);
      done = true;
      if (rd) data = summarizeLog(h.splitLines(rd.text));
    });
    return { data: data || summarizeLog([]), meta: baseMeta('entries', r) };
  });
}

module.exports = { fileStats, grepCount, multiGrep, fileHeaders, fileSections, logSummary, MAX_WORK, baseMeta, perFile };
