'use strict';
// Percorso ottimizzato della ricetta grep_rank e infrastruttura condivisa delle ricette di testo:
// scansione dei file senza materializzare le corrispondenze (nessun tetto list_cap). Esatto oppure E_INCOMPLETE.
const fs = require('node:fs');
const cov = require('./coverage.cjs');

// Cause che rendono il risultato non esatto; text_truncated riguarda solo il testo restituito, non i dati.
const IGNORED = ['text_truncated'];

// Legge il testo normalizzato di un file sicuro; null (con causa registrata) se troppo grande o binario.
function readChecked(h, ctx, s) {
  const st = fs.statSync(s.abs);
  if (st.size > h.FILE_MAX) return h.note(ctx, 'file_too_large', 1), null;
  const text = h.readText(s.abs, st.size);
  if (text.includes('\0')) return h.note(ctx, 'binary', 1), null;
  return { text, bytes: st.size };
}

// Visita i file del glob in ordine stabile; visit(path, secure). Restituisce i file scansionati e quelli esclusi.
function forEachFile(h, st, glob, visit) {
  const m = h.matchFiles(st.ctx, undefined, glob);
  let scanned = 0, excluded = 0;
  for (const f of m.files) {
    h.checkClock(st, null);
    const s = h.trySecure(st.ctx, f);
    if (!s) { excluded += 1; continue; }
    scanned += 1;
    visit(f, s);
  }
  return { scanned, excluded };
}

// Esegue body() con la copertura attiva: esito esatto {data, meta, cov} oppure {incomplete, cov}.
function withCoverage(st, body) {
  st.ctx.cov = cov.empty();
  let r;
  try { r = body(); } finally { var c = st.ctx.cov; st.ctx.cov = null; }
  const causes = cov.causesExcept(c, IGNORED);
  if (Object.keys(causes).length > 0) return { incomplete: Object.entries(causes).map(([k, v]) => `${k}=${v}`).join(','), cov: c };
  return { data: r.data, meta: r.meta, cov: c };
}

function countLines(h, ctx, s, re) {
  const r = readChecked(h, ctx, s);
  if (!r) return 0;
  let n = 0;
  for (const line of h.splitLines(r.text)) if (re.test(line)) n += 1;
  return n;
}

function rank(counts, limit, cmpStr) {
  const all = [...counts.entries()].sort((a, b) => b[1] - a[1] || cmpStr(a[0], b[0]));
  return all.slice(0, limit).map(([p, n]) => [p, n]);
}

// st e' lo stato di newState(); h raccoglie gli helper di ptc-local.cjs (iniettati per evitare dipendenze circolari).
function grepRank(h, st, args) {
  return withCoverage(st, () => {
    const re = h.compileRegex(args.pattern), counts = new Map();
    const r = forEachFile(h, st, args.glob, (f, s) => {
      const n = countLines(h, st.ctx, s, re);
      if (n > 0) counts.set(f, n);
    });
    const meta = { unit: 'matchingLines', complete: true, filesScanned: r.scanned, excluded: r.excluded, truncated: false };
    return { data: rank(counts, args.limit, h.cmpStr), meta };
  });
}

module.exports = { grepRank, forEachFile, readChecked, withCoverage };
