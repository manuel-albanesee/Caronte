'use strict';
// Copertura dei dati del PTC locale: tiene a parte (mai dentro le righe) le cause per cui un valore
// puo' essere parziale. Funzioni pure, nessun I/O. I messaggi riportano solo tipo e conteggio.
const CAUSES = ['list_cap', 'max_per_file', 'file_too_large', 'binary', 'text_truncated', 'max_walk', 'work_cap', 'section_cap'];

const empty = () => ({ complete: true, causes: Object.fromEntries(CAUSES.map((c) => [c, 0])) });

function add(cov, cause, n = 1) {
  if (!CAUSES.includes(cause)) throw new Error('causa di copertura sconosciuta: ' + cause);
  if (n <= 0) return cov;
  cov.causes[cause] += n;
  cov.complete = false;
  return cov;
}

function merge(a, b) {
  const out = empty();
  for (const c of CAUSES) add(out, c, (a ? a.causes[c] : 0) + (b ? b.causes[c] : 0));
  return out;
}

// Somma in place le cause di src dentro target (src puo' essere assente).
function absorb(target, src) {
  if (src) for (const c of CAUSES) add(target, c, src.causes[c]);
  return target;
}

const isComplete =(cov) => !cov || cov.complete === true;

function describe(cov) {
  return CAUSES.filter((c) => cov.causes[c] > 0).map((c) => `${c}=${cov.causes[c]}`).join(',');
}

function assertComplete(cov, op) {
  if (isComplete(cov)) return;
  const err = new Error(`${op}: dati incompleti (${describe(cov)})`);
  err.code = 'E_INCOMPLETE';
  err.causes = Object.fromEntries(CAUSES.filter((c) => cov.causes[c] > 0).map((c) => [c, cov.causes[c]]));
  throw err;
}

const causesOf = (cov) => Object.fromEntries(CAUSES.filter((c) => cov.causes[c] > 0).map((c) => [c, cov.causes[c]]));

// Cause presenti ignorando quelle elencate (es. text_truncated non altera un conteggio di righe).
const causesExcept = (cov, ignored) => Object.fromEntries(Object.entries(causesOf(cov)).filter(([c]) => !ignored.includes(c)));

module.exports = { CAUSES, empty, add, merge, absorb, isComplete, describe, assertComplete, causesOf, causesExcept };
