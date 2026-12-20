'use strict';
// Coerenza di docs/Caronte_PTC_Benchmark.md con i 9 results.json finali. Non avvia claude e non scrive file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bench = require('../tools/ptc-bench/ptc-bench.cjs');

const ROOT = path.resolve(__dirname, '..');
const DOC = path.join(ROOT, 'docs', 'Caronte_PTC_Benchmark.md');
const START = '<!-- ptc-bench:start -->';
const END = '<!-- ptc-bench:end -->';
const CELLS = ['03b_overhead', '04b_overhead_delega', '05b_k1', '06b_k3', '07b_k5', '08b_k10', '09b_k20', '10b_k50', '11_k10_free'];
const SECTIONS = ['Metodo', 'Overhead fisso', 'Punto di pareggio', 'Fan-out', 'Delega', 'Limiti', 'Conclusione'];
const NOTE = 'costUsd con abbonamento = equivalente a listino, non addebito';

const resultPaths = CELLS.map((c) => path.join(ROOT, '.icm', 'ptc-bench-v2', c, 'output', 'ptc-bench-002', 'results.json'));
const readDoc = () => fs.readFileSync(DOC, 'utf8');
const count = (text, needle) => text.split(needle).length - 1;
const results = () => resultPaths.map((p) => JSON.parse(fs.readFileSync(p, 'utf8')));
const outsideBlock = (t) => t.slice(0, t.indexOf(START)) + t.slice(t.indexOf(END) + END.length);
const headings = (t) => [...t.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
const section = (t, name) => {
  const m = new RegExp(`^## ${name}$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(outsideBlock(t));
  return m ? m[1] : '';
};

test('il documento esiste e ha le 7 sezioni nell\'ordine', () => {
  assert.ok(fs.existsSync(DOC));
  assert.deepEqual(headings(outsideBlock(readDoc())), SECTIONS);
});

test('i marcatori compaiono una sola volta e in ordine', () => {
  const t = readDoc();
  assert.equal(count(t, START), 1);
  assert.equal(count(t, END), 1);
  assert.ok(t.indexOf(START) < t.indexOf(END));
});

test('i 9 results.json esistono e rispettano il protocollo', () => {
  for (const p of resultPaths) assert.ok(fs.existsSync(p), p);
  const all = results();
  for (const r of all) {
    assert.equal(r.schema, 2);
    assert.equal(r.model, 'sonnet');
    assert.ok(Array.isArray(r.runs) && r.runs.length > 0);
  }
  const keys = all.map((r) => `${r.cell}|${r.arms.join(',')}`);
  assert.equal(new Set(keys).size, 9);
  const free = all.filter((r) => r.arms.join(',') === 'on-free');
  assert.equal(free.length, 1);
  assert.equal(free[0].k, 10);
  assert.equal(free[0].summary['on-free'].nAttempts, 5);
  assert.deepEqual(all.filter((r) => r.k).map((r) => r.k).sort((a, b) => a - b), [1, 3, 5, 10, 10, 20, 50]);
});

test('i run validi rispettano la regola validCost', () => {
  for (const r of results()) {
    for (const run of r.runs.filter((x) => x.validCost && !x.warmup)) {
      assert.equal(run.answerOk, true);
      if (run.arm === 'on' && r.k) assert.ok(run.ptcCalls >= 1);
      if (run.arm === 'off') assert.equal(run.ptcCalls, 0);
    }
  }
});

test('il blocco nel documento e identico a buildReport sui 9 file', () => {
  const t = readDoc();
  const block = t.slice(t.indexOf(START), t.indexOf(END) + END.length);
  assert.equal(block, bench.buildReport(results()));
});

test('il blocco contiene i verdetti attesi e nessun risparmio', () => {
  const block = bench.buildReport(results());
  assert.ok(block.includes('accuratezza-inferiore'));
  assert.ok(block.includes('nessun-risparmio'));
  assert.ok(block.includes('insufficiente'));
  assert.ok(block.includes('breakEven: nessuno'));
});

test('la Conclusione riporta la riga breakEven calcolata', () => {
  const line = bench.buildReport(results()).split('\n').find((l) => l.startsWith('breakEven:'));
  assert.ok(line);
  assert.ok(section(readDoc(), 'Conclusione').split('\n').includes(line));
});

test('i Limiti contengono la nota sul costo con abbonamento', () => {
  assert.ok(section(readDoc(), 'Limiti').includes(NOTE));
});
