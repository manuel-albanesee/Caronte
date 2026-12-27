'use strict';
// Pertinenza di reuse-search sul repository reale (fase 03_misura, Q1-Q5).
// Nessuna asserzione su posizioni esatte o conteggi totali: la tabella si stampa con t.diagnostic.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { search, formatText, main } = require('../tools/ptc-local/reuse-search.cjs');
const { declarationsOf } = require('../tools/ptc-local/js-symbols.cjs');

const ROOT = fs.realpathSync.native(path.join(__dirname, '..'));
const TOP = 5;
const MAX_TEXT = 2048;

// Funzioni accettate: nome -> file in cui la dichiarazione e valida.
const REQUESTS = [
  { id: 'T1', set: 'taratura', query: 'leggi un file JSON', accepted: { readJson: ['.claude/routing/attempts.cjs', '.claude/routing/light-path.cjs', '.claude/routing/quality-receipt.cjs', 'auto-update.cjs', 'tools/ptc-bench/live-v3.cjs', 'tools/ptc-bench/ptc-bench.cjs', 'tools/caronte-bench/bench.cjs', 'tools/static-analysis/lint-backlog.cjs'] } },
  { id: 'T2', set: 'taratura', query: 'write a file atomically', accepted: { atomicWrite: ['install.cjs', 'tools/ptc-bench/live-v3.cjs', 'tools/ptc-bench/ptc-bench.cjs'] } },
  { id: 'T3', set: 'da parte', query: "calcola l'hash sha256 di un buffer", accepted: { sha256: ['isolation.cjs', 'isolated-delivery.cjs', '.claude/routing/light-path.cjs', 'tools/caronte-bench/bench.cjs'], hash: ['.claude/routing/icm.cjs', 'install.cjs'], sha: ['tools/ptc-local/ptc-local.cjs', 'tools/ptc-local/ptc-mcp-server.cjs'] } },
  { id: 'T4', set: 'taratura', query: 'run a git command and return stdout', accepted: { git: ['.claude/routing/delivery.cjs', '.claude/routing/light-path.cjs', 'isolation.cjs', 'isolated-delivery.cjs', 'repository-setup.cjs', 'auto-update.cjs', 'tools/ptc-bench/ptc-bench.cjs'], gitOut: ['tools/caronte-bench/bench.cjs'] } },
  { id: 'T5', set: 'taratura', query: 'percorso reale seguendo i symlink anche se il file non esiste', accepted: { realResolve: ['.claude/routing/delivery.cjs'], realOf: ['tools/ptc-local/ptc-mcp-server.cjs'] } },
  { id: 'T6', set: 'taratura', query: 'tokenize JavaScript source', accepted: { tokenize: ['tools/ptc-local/js-deps.cjs'] } },
  { id: 'T7', set: 'taratura', query: 'estrai le dipendenze require e import', accepted: { extractDeps: ['tools/ptc-local/js-deps.cjs'] } },
  { id: 'T8', set: 'da parte', query: 'canonical JSON serialization with sorted keys', accepted: { canonical: ['tools/ptc-local/ptc-local.cjs', 'tools/ptc-local/recipe-index.cjs'], canonicalJson: ['isolation.cjs'] } },
  { id: 'T9', set: 'taratura', query: 'valida un piano PTC', accepted: { validatePlan: ['tools/ptc-local/ptc-local.cjs'] } },
  { id: 'T10', set: 'da parte', query: 'find the git directory of a repository', accepted: { resolveGitDir: ['tools/ptc-local/ptc-local.cjs'] } },
  { id: 'T11', set: 'da parte', query: 'crea una cache con limite di voci e byte', accepted: { createCache: ['tools/ptc-local/cache.cjs'] } },
  { id: 'T12', set: 'taratura', query: 'node flags to run TypeScript tests', accepted: { nodeTypeScriptFlags: ['.claude/routing/delivery.cjs'] } },
];

const NEGATIVES = [
  { id: 'N1', query: "calcola l'IVA di una fattura" },
  { id: 'N2', query: 'connect to a PostgreSQL database and run migrations' },
  { id: 'N3', query: "converti un'immagine PNG in JPEG" },
  { id: 'N4', query: 'pair a Bluetooth device' },
];

// Una funzione accettata esiste ancora nei file indicati? (altrimenti la richiesta e non valutabile)
function stillDeclared(req) {
  return Object.entries(req.accepted).some(([name, files]) => files.some((f) => {
    try {
      return declarationsOf(fs.readFileSync(path.join(ROOT, f), 'utf8')).some((d) => d.name === name);
    } catch {
      return false;
    }
  }));
}

let cache = null;
// Una sola ricerca per richiesta, in processo.
function measure() {
  if (cache) return cache;
  const rows = REQUESTS.map((req) => {
    const res = search(ROOT, req.query, { limit: TOP });
    const idx = res.results.findIndex((r) => (req.accepted[r.name] || []).includes(r.file));
    const ok = idx >= 0 && idx < TOP;
    return { req, res, evaluable: stillDeclared(req), ok, pos: idx + 1, score: idx >= 0 ? res.results[idx].score : null };
  });
  const negatives = NEGATIVES.map((neg) => {
    let out = '';
    const code = main(['--json', '--root', ROOT, '--', neg.query], { stdout: { write: (s) => { out += s; } }, stderr: { write() {} }, cwd: ROOT });
    return { neg, code, out, parsed: JSON.parse(out) };
  });
  cache = { rows, negatives };
  return cache;
}

const fmt = (x) => (x === null ? '-' : x.toFixed(1));

test('Q1 richieste: almeno 10 su 12 e almeno 3 su 4 da parte', (t) => {
  const { rows } = measure();
  for (const r of rows) {
    const first = r.res.results[0] ? r.res.results[0].name : '-';
    t.diagnostic(`${r.req.id} [${r.req.set}] "${r.req.query}" valutabile=${r.evaluable} riuscita=${r.ok} posizione=${r.ok ? r.pos : '-'} punteggio=${fmt(r.score)} soglia=${r.res.threshold.toFixed(1)} primo=${first}`);
  }
  const ev = rows.filter((r) => r.evaluable);
  assert.ok(ev.length >= 8, `richieste valutabili ${ev.length} su ${rows.length}: aggiornare le richieste`);
  const need = Math.ceil((10 * ev.length) / 12);
  const got = ev.filter((r) => r.ok).length;
  const aside = ev.filter((r) => r.req.set === 'da parte');
  const needAside = Math.ceil((3 * aside.length) / 4);
  const gotAside = aside.filter((r) => r.ok).length;
  const firsts = ev.filter((r) => r.ok && r.pos === 1).length;
  t.diagnostic(`riuscite ${got}/${ev.length} (minimo ${need}); da parte ${gotAside}/${aside.length} (minimo ${needAside}); primo posto ${firsts}/${ev.length} (minimo 6, non bloccante)`);
  assert.ok(got >= need, `richieste riuscite ${got}/${ev.length}, minimo ${need}`);
  assert.ok(gotAside >= needAside, `richieste da parte riuscite ${gotAside}/${aside.length}, minimo ${needAside}`);
});

test('Q2 richieste negative: nessun risultato e uscita 1', (t) => {
  for (const { neg, code, parsed } of measure().negatives) {
    t.diagnostic(`${neg.id} "${neg.query}" risultati=${parsed.results.length} uscita=${code} soglia=${parsed.threshold} primo=${parsed.results[0] ? `${parsed.results[0].name} punteggio=${parsed.results[0].score}` : '-'}`);
  }
  for (const { neg, code, parsed } of measure().negatives) {
    assert.deepEqual(parsed.results.map((r) => r.name), [], `${neg.id} deve restare vuota`);
    assert.equal(code, 1, `${neg.id} deve uscire con 1`);
  }
});

test('Q3 il repository reale e letto per intero', () => {
  for (const { res } of measure().rows) {
    assert.ok(res.scanned.files >= 100, `file letti ${res.scanned.files}`);
    assert.equal(res.scanned.truncated, false);
  }
});

test('Q4 ogni testo entro 2048 byte', () => {
  const { rows, negatives } = measure();
  for (const { req, res } of rows) assert.ok(Buffer.byteLength(formatText(res)) <= MAX_TEXT, `${req.id} oltre ${MAX_TEXT} byte`);
  for (const { neg, parsed } of negatives) assert.ok(Buffer.byteLength(formatText({ ...parsed, query: neg.query })) <= MAX_TEXT, `${neg.id} oltre ${MAX_TEXT} byte`);
});

// Q5: insieme da parte (punto 10), eseguito una sola volta dopo la modifica.
const ASIDE_POS = [
  { id: 'P1', query: 'commento sopra una dichiarazione', accepted: { commentAbove: ['tools/ptc-local/js-symbols.cjs'] } },
  { id: 'P2', query: 'dividi un identificatore in parole', accepted: { splitIdent: ['tools/ptc-local/reuse-search.cjs'] } },
  { id: 'P3', query: 'check whether a path is inside a root directory', accepted: { inside: ['tools/ptc-local/ptc-local.cjs', 'tools/ptc-local/reuse-search.cjs', '.claude/routing/icm.cjs', '.claude/routing/isolation-guard.cjs'] } },
  { id: 'P4', query: 'list files by walking a directory tree', accepted: { walkFiles: ['tools/ptc-local/ptc-local.cjs'], listFiles: ['tools/ptc-local/reuse-search.cjs'] } },
];
const ASIDE_NEG = [
  { id: 'M1', query: 'send the user a confirmation email' },
  { id: 'M2', query: 'ordina una playlist di canzoni per artista' },
  { id: 'M3', query: 'convert Celsius temperature to Fahrenheit' },
  { id: 'M4', query: 'prenota un tavolo al ristorante' },
];

test('Q5 insieme da parte: almeno 3 positive su 4 nei primi 5 e 3 negative su 4 vuote', (t) => {
  const pos = ASIDE_POS.map((req) => {
    const res = search(ROOT, req.query, { limit: TOP });
    const idx = res.results.findIndex((r) => (req.accepted[r.name] || []).includes(r.file));
    return { req, res, evaluable: stillDeclared(req), ok: idx >= 0 && idx < TOP, pos: idx + 1, score: idx >= 0 ? res.results[idx].score : null };
  });
  const neg = ASIDE_NEG.map((n) => ({ n, res: search(ROOT, n.query, { limit: TOP }) }));
  for (const r of pos) {
    const first = r.res.results[0] ? r.res.results[0].name : '-';
    t.diagnostic(`${r.req.id} "${r.req.query}" valutabile=${r.evaluable} riuscita=${r.ok} posizione=${r.ok ? r.pos : '-'} punteggio=${fmt(r.score)} soglia=${r.res.threshold.toFixed(1)} primo=${first}`);
  }
  for (const { n, res } of neg) {
    const f = res.results[0];
    t.diagnostic(`${n.id} "${n.query}" risultati=${res.results.length} soglia=${res.threshold.toFixed(1)} primo=${f ? `${f.name} punteggio=${fmt(f.score)}` : '-'}`);
  }
  const ev = pos.filter((r) => r.evaluable);
  assert.ok(ev.length >= 3, `richieste valutabili ${ev.length} su ${pos.length}: aggiornare le richieste`);
  const need = Math.ceil((3 * ev.length) / 4);
  const got = ev.filter((r) => r.ok).length;
  assert.ok(got >= need, `positive riuscite ${got}/${ev.length}, minimo ${need}`);
  const empty = neg.filter((x) => x.res.results.length === 0).length;
  assert.ok(empty >= 3, `negative vuote ${empty}/4, minimo 3`);
});
