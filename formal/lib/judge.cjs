'use strict';
// Giudizio puro degli esiti TLC e Z3: nessun processo, solo dati.

const STATS_RE = /([0-9,]+) states generated, ([0-9,]+) distinct states found, ([0-9,]+) states left on queue/g;

const toInt = (s) => parseInt(s.replace(/,/g, ''), 10);

// Ultima riga di statistiche TLC, oppure null.
function parseStats(out) {
  const all = [...String(out || '').matchAll(STATS_RE)];
  if (all.length === 0) return null;
  const m = all[all.length - 1];
  return { generated: toInt(m[1]), distinct: toInt(m[2]), remaining: toInt(m[3]) };
}

const fail = (reason) => ({ ok: false, reason });

// Controlli sul processo: timeout, avvio, output vuoto.
function processProblem(r) {
  if (r.timedOut) return 'timeout';
  if (r.error) return 'avvio fallito: ' + r.error.message;
  if (!r.out) return 'output vuoto';
  return null;
}

// Con exit atteso 0 servono statistiche e coda vuota.
function statsProblem(out) {
  const st = parseStats(out);
  if (!st) return 'statistiche assenti';
  if (st.remaining !== 0) return 'coda non vuota: ' + st.remaining;
  return null;
}

function tlcProblem(c, r) {
  const p = processProblem(r);
  if (p) return p;
  if (r.code !== c.exit) return 'exit ' + r.code + ' atteso ' + c.exit;
  if (!r.out.includes(c.marker)) return 'marcatore assente';
  return c.exit === 0 ? statsProblem(r.out) : null;
}

function judgeTlc(c, r) {
  const reason = tlcProblem(c, r);
  return reason ? fail(reason) : { ok: true, reason: null };
}

// Prima riga non vuota, senza BOM e spazi.
function parseVerdict(out) {
  const lines = String(out || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const first = lines.find((l) => l.trim() !== '');
  return first === undefined ? '' : first.trim();
}

function judgeZ3(c, r) {
  if (r.timedOut) return fail('timeout');
  if (r.error) return fail('avvio fallito: ' + r.error.message);
  const verdict = parseVerdict(r.out);
  if (verdict !== c.expected) return fail('verdetto ' + (verdict || 'vuoto') + ' atteso ' + c.expected);
  return { ok: true, reason: null };
}

function tlcArgs(jar, c, metadir) {
  return ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-workers', '1',
    '-config', c.id + '.cfg', '-metadir', metadir, c.module];
}

function z3Args(sec) {
  return ['-smt2', '-in', '-T:' + sec];
}

module.exports = { parseStats, judgeTlc, parseVerdict, judgeZ3, tlcArgs, z3Args };
