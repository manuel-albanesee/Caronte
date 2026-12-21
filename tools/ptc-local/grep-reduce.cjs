'use strict';
// Percorso ottimizzato della ricetta grep_rank: conta le righe corrispondenti per file durante la scansione,
// senza materializzare le corrispondenze (nessun tetto list_cap). Esatto oppure E_INCOMPLETE.
const fs = require('node:fs');
const cov = require('./coverage.cjs');

// Cause che rendono il conteggio non esatto; text_truncated riguarda solo il testo restituito, non il conteggio.
const IGNORED = ['text_truncated'];

function countFile(h, ctx, s, re) {
  const st = fs.statSync(s.abs);
  if (st.size > h.FILE_MAX) return h.note(ctx, 'file_too_large', 1), 0;
  const text = h.readText(s.abs, st.size);
  if (text.includes('\0')) return h.note(ctx, 'binary', 1), 0;
  let n = 0;
  for (const line of h.splitLines(text)) if (re.test(line)) n += 1;
  return n;
}

function scan(h, st, args) {
  const ctx = st.ctx, re = h.compileRegex(args.pattern), counts = new Map();
  const m = h.matchFiles(ctx, undefined, args.glob);
  let scanned = 0, excluded = 0;
  for (const f of m.files) {
    h.checkClock(st, null);
    const s = h.trySecure(ctx, f);
    if (!s) { excluded += 1; continue; }
    scanned += 1;
    const n = countFile(h, ctx, s, re);
    if (n > 0) counts.set(f, n);
  }
  return { counts, scanned, excluded };
}

function rank(counts, limit, cmpStr) {
  const all = [...counts.entries()].sort((a, b) => b[1] - a[1] || cmpStr(a[0], b[0]));
  return all.slice(0, limit).map(([p, n]) => [p, n]);
}

// st e' lo stato di newState(); h raccoglie gli helper di ptc-local.cjs (iniettati per evitare dipendenze circolari).
function grepRank(h, st, args) {
  st.ctx.cov = cov.empty();
  const r = scan(h, st, args);
  const causes = cov.causesExcept(st.ctx.cov, IGNORED);
  const c = st.ctx.cov;
  st.ctx.cov = null;
  if (Object.keys(causes).length > 0) return { incomplete: Object.entries(causes).map(([k, v]) => `${k}=${v}`).join(','), cov: c };
  const data = rank(r.counts, args.limit, h.cmpStr);
  return { data, meta: { unit: 'matchingLines', complete: true, filesScanned: r.scanned, excluded: r.excluded, truncated: false }, cov: c };
}

module.exports = { grepRank };
