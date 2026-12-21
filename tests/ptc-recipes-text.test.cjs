'use strict';
// Ricette di testo (P1.2, fase 05): file_stats, grep_count, multi_grep, file_headers, file_sections, log_summary.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan, canonical, EXIT } = require('../tools/ptc-local/ptc-local.cjs');
const { RECIPES } = require('../tools/ptc-local/recipes.cjs');

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-text-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const run = (root, r) => runPlan(JSON.stringify(r), { root });
const val = async (root, r) => JSON.parse((await run(root, r)).stdout);
const code = (r) => JSON.parse(r.stdout).error.code;
const missing = path.join(os.tmpdir(), 'ptc-text-inesistente-' + process.pid);

// Verifica comune: ogni richiesta non valida da E_SCHEMA anche con radice inesistente (nessun I/O prima della validazione).
async function assertSchema(list) {
  for (const b of list) {
    const r = await run(missing, b);
    assert.equal(r.exitCode, EXIT.E_SCHEMA, JSON.stringify(b));
    assert.equal(code(r), 'E_SCHEMA');
  }
}
async function assertIncomplete(root, r, cause) {
  const out = await run(root, r);
  assert.equal(out.exitCode, EXIT.E_INCOMPLETE, out.stdout);
  assert.match(JSON.parse(out.stdout).error.message, new RegExp(cause));
}

test('registro: sei nuove ricette con revisione 1', () => {
  for (const id of ['file_stats', 'grep_count', 'multi_grep', 'file_headers', 'file_sections', 'log_summary']) {
    assert.equal(RECIPES[id].id, id);
    assert.equal(RECIPES[id].revision, 1);
  }
});

test('file_stats: byte, righe e punti di codice', async () => {
  const root = mk({ 'a/u.txt': 'è😀\n', 'a/c.txt': 'x\r\ny\r\n', 'a/e.txt': '', 'a/n.txt': 'a\nb' });
  const v = await val(root, { recipe: 'file_stats', glob: 'a/*.txt' });
  assert.deepEqual(v.data, [
    ['a/c.txt', { bytes: 6, lines: 2, chars: 4 }], ['a/e.txt', { bytes: 0, lines: 0, chars: 0 }],
    ['a/n.txt', { bytes: 3, lines: 2, chars: 3 }], ['a/u.txt', { bytes: 7, lines: 1, chars: 3 }],
  ]);
  assert.deepEqual(v.meta.units, { bytes: 'bytes', lines: 'lines', chars: 'codePoints' });
  assert.equal((await run(root, { recipe: 'file_stats', glob: 'a/*.txt' })).stdout, canonical(v) + '\n');
});

test('file_stats: E_SCHEMA e E_INCOMPLETE', async () => {
  await assertSchema([{ recipe: 'file_stats' }, { recipe: 'file_stats', glob: '' }, { recipe: 'file_stats', glob: 5 }, { recipe: 'file_stats', glob: '*', extra: 1 }, { recipe: 'file_stats', glob: '*', steps: [] }]);
  const root = mk({ 'a/big.txt': 'x'.repeat(262145), 'a/bin.dat': 'a\0b' });
  await assertIncomplete(root, { recipe: 'file_stats', glob: 'a/*' }, 'file_too_large');
  await assertIncomplete(root, { recipe: 'file_stats', glob: 'a/bin.dat' }, 'binary');
});

test('grep_count: righe e occorrenze', async () => {
  const root = mk({ 'a/x.txt': 'TODO TODO\nok\nTODO\n', 'a/y.txt': 'niente\n' });
  const lines = await val(root, { recipe: 'grep_count', pattern: 'TODO', glob: 'a/*.txt' });
  assert.deepEqual(lines.data, [['a/x.txt', 2]]);
  assert.equal(lines.meta.unit, 'matchingLines');
  assert.equal(lines.meta.total, 2);
  const occ = await val(root, { recipe: 'grep_count', pattern: 'TODO', glob: 'a/*.txt', unit: 'occurrences' });
  assert.deepEqual(occ.data, [['a/x.txt', 3]]);
  assert.equal(occ.meta.unit, 'occurrences');
  assert.equal(occ.meta.total, 3);
  const one = await val(root, { recipe: 'grep_count', pattern: 'TODO', glob: 'a/*.txt', unit: 'lines' });
  assert.deepEqual(one.data, lines.data);
});

test('grep_count: corrispondenza di lunghezza zero termina, limit tronca', async () => {
  const root = mk({ 'a/x.txt': 'ab\n', 'a/y.txt': 'ab\n' });
  const z = await val(root, { recipe: 'grep_count', pattern: 'x*', glob: 'a/*.txt', unit: 'occurrences' });
  assert.ok(z.data.length === 2 && z.data[0][1] >= 2);
  const l = await val(root, { recipe: 'grep_count', pattern: 'a', glob: 'a/*.txt', limit: 1 });
  assert.deepEqual(l.data, [['a/x.txt', 1]]);
  assert.equal(l.meta.truncated, true);
  assert.equal(l.meta.total, 2);
});

test('grep_count: E_SCHEMA e E_INCOMPLETE', async () => {
  const b = { recipe: 'grep_count', pattern: 'x', glob: '*' };
  await assertSchema([{ recipe: 'grep_count', glob: '*' }, { recipe: 'grep_count', pattern: 'x' }, { ...b, unit: 'words' }, { ...b, unit: 3 }, { ...b, limit: 0 }, { ...b, limit: 101 }, { ...b, extra: 1 }, { ...b, pattern: 'x'.repeat(201) }]);
  const root = mk({ 'a/big.txt': 'x'.repeat(262145) });
  await assertIncomplete(root, { ...b, glob: 'a/*' }, 'file_too_large');
});

test('multi_grep: conteggi per pattern, solo file con almeno un risultato', async () => {
  const root = mk({ 'a/x.txt': 'foo bar\nfoo\nbaz\n', 'a/y.txt': 'niente\n' });
  const v = await val(root, { recipe: 'multi_grep', patterns: ['foo', 'bar', 'zzz'], glob: 'a/*.txt' });
  assert.deepEqual(v.data, [['a/x.txt', [2, 1, 0]]]);
  assert.equal(v.meta.unit, 'matchingLinesPerPattern');
});

test('multi_grep: E_SCHEMA (duplicati, limiti) e work_cap', async () => {
  const g = '*';
  const eleven = Array.from({ length: 11 }, (_, i) => 'p' + i);
  await assertSchema([
    { recipe: 'multi_grep', glob: g }, { recipe: 'multi_grep', patterns: [], glob: g }, { recipe: 'multi_grep', patterns: ['a', 'a'], glob: g },
    { recipe: 'multi_grep', patterns: eleven, glob: g }, { recipe: 'multi_grep', patterns: ['a', ''], glob: g }, { recipe: 'multi_grep', patterns: 'a', glob: g },
    { recipe: 'multi_grep', patterns: ['a'.repeat(201)], glob: g }, { recipe: 'multi_grep', patterns: ['a'] }, { recipe: 'multi_grep', patterns: ['a'], glob: g, extra: 1 },
  ]);
  const root = mk({ 'a/1.txt': 'x\n'.repeat(130000), 'a/2.txt': 'x\n'.repeat(130000), 'a/3.txt': 'x\n'.repeat(130000), 'a/4.txt': 'x\n'.repeat(130000) });
  const ten = Array.from({ length: 10 }, (_, i) => 'p' + i);
  await assertIncomplete(root, { recipe: 'multi_grep', patterns: ten, glob: 'a/*.txt' }, 'work_cap');
});

test('file_headers: prime righe, BOM e CRLF equivalenti, file vuoto', async () => {
  const root = mk({ 'a/1.txt': 'uno\ndue\ntre\n', 'a/2.txt': '﻿uno\r\ndue\r\ntre\r\n', 'a/3.txt': '' });
  const v = await val(root, { recipe: 'file_headers', glob: 'a/*.txt', lines: 2 });
  assert.deepEqual(v.data, [['a/1.txt', ['uno', 'due']], ['a/2.txt', ['uno', 'due']], ['a/3.txt', []]]);
  assert.equal(v.meta.unit, 'lines');
  const d = await val(root, { recipe: 'file_headers', glob: 'a/1.txt' });
  assert.deepEqual(d.data, [['a/1.txt', ['uno']]]);
});

test('file_headers: E_SCHEMA e list_cap', async () => {
  const b = { recipe: 'file_headers', glob: '*' };
  await assertSchema([{ recipe: 'file_headers' }, { ...b, lines: 0 }, { ...b, lines: 21 }, { ...b, lines: 1.5 }, { ...b, lines: '2' }, { ...b, extra: 1 }]);
  const files = {};
  for (let i = 0; i < 1001; i += 1) files[String(i).padStart(4, '0')] = 'x\n';
  await assertIncomplete(mk(files), b, 'list_cap');
});

test('file_sections: found, vuota, first e all', async () => {
  const root = mk({ 'a/d.md': '## A\nuno\ndue\n## B\n## C\ntre\nFINE\nfuori\n', 'a/n.md': 'niente\n' });
  const base = { recipe: 'file_sections', path: 'a/d.md', start: '^## ' };
  const all = await val(root, base);
  assert.deepEqual(all.data, { found: true, sections: [[2, ['uno', 'due']], [5, []], [6, ['tre', 'FINE', 'fuori']]] });
  const first = await val(root, { ...base, mode: 'first' });
  assert.deepEqual(first.data, { found: true, sections: [[2, ['uno', 'due']]] });
  const ended = await val(root, { ...base, end: '^FINE' });
  assert.deepEqual(ended.data.sections[2], [6, ['tre']]);
  assert.equal(ended.data.sections.length, 3);
  const none = await val(root, { ...base, path: 'a/n.md' });
  assert.deepEqual(none.data, { found: false, sections: [] });
});

test('file_sections: E_SCHEMA e section_cap', async () => {
  const b = { recipe: 'file_sections', path: 'a.md', start: '^#' };
  await assertSchema([{ recipe: 'file_sections', path: 'a.md' }, { recipe: 'file_sections', start: 'x' }, { ...b, mode: 'tutte' }, { ...b, end: '' }, { ...b, start: 5 }, { ...b, extra: 1 }, { ...b, start: 'x'.repeat(201) }]);
  const root = mk({ 'a.md': '# x\n'.repeat(51) });
  await assertIncomplete(root, b, 'section_cap');
  const ok = mk({ 'a.md': '# x\n'.repeat(50) });
  assert.equal((await val(ok, b)).data.sections.length, 50);
});

test('log_summary: voci, continuazioni, orfane, istanti, livelli', async () => {
  const log = ['orfana', '2024-01-02T10:00:00Z INFO avvio', '  at riga', '2024-01-01T09:00:00Z ERROR guasto', 'dettaglio', '2024-13-45T10:00:00Z WARN data errata', '2024-01-03T11:00:00Z INFO fine', ''].join('\n');
  const root = mk({ 'l.log': log });
  const v = await val(root, { recipe: 'log_summary', path: 'l.log', format: 'iso8601' });
  assert.deepEqual(v.data, { entries: 4, invalidTimestamp: 1, continuationLines: 2, orphanLines: 1, first: '2024-01-01T09:00:00Z', last: '2024-01-03T11:00:00Z', byLevel: { ERROR: 1, INFO: 2, WARN: 1 } });
  assert.equal(v.meta.unit, 'entries');
});

test('log_summary: E_SCHEMA e file_too_large', async () => {
  await assertSchema([{ recipe: 'log_summary', path: 'l.log' }, { recipe: 'log_summary', path: 'l.log', format: 'syslog' }, { recipe: 'log_summary', format: 'iso8601' }, { recipe: 'log_summary', path: 'l.log', format: 'iso8601', extra: 1 }]);
  const root = mk({ 'l.log': 'x'.repeat(262145) });
  await assertIncomplete(root, { recipe: 'log_summary', path: 'l.log', format: 'iso8601' }, 'file_too_large');
});

// ---- Mutation testing: log_summary (zone, validita, ordine), confini e meta esatti ----
async function span(lines) {
  const root = mk({ 'l.log': lines.map((t) => t + ' INFO x').join('\n') + '\n' });
  const d = (await val(root, { recipe: 'log_summary', path: 'l.log', format: 'iso8601' })).data;
  return { first: d.first, last: d.last, invalid: d.invalidTimestamp };
}

test('log_summary: zone orarie confrontate in millisecondi esatti', async () => {
  const cases = [
    ['2024-01-01T10:00:00+05:30', '2024-01-01T04:30:00Z'], ['2024-01-01T10:00:00+0530', '2024-01-01T04:30:00Z'],
    ['2024-01-01T10:00:00+02:00', '2024-01-01T08:00:00Z'], ['2024-01-01T10:00:00-05:00', '2024-01-01T15:00:00Z'],
    ['2024-01-01T10:00:00-0130', '2024-01-01T11:30:00Z'], ['2024-01-01T10:00:00+14:00', '2023-12-31T20:00:00Z'],
    ['2024-01-01T10:00:00Z', '2024-01-01T10:00:00Z'], ['2024-01-01T10:00:00', '2024-01-01T10:00:00Z'],
  ];
  for (const [zoned, utc] of cases) {
    const t = Date.parse(utc);
    const before = new Date(t - 1000).toISOString().replace('.000', ''), after = new Date(t + 1000).toISOString().replace('.000', '');
    const r = await span([zoned, after, before]);
    assert.deepEqual([r.first, r.last], [before, after], zoned);
    const r2 = await span([after, zoned, before]);
    assert.deepEqual([r2.first, r2.last], [before, after], zoned);
  }
});

test('log_summary: istanti uguali mantengono la prima riga, ordine decrescente, frazioni', async () => {
  let r = await span(['2024-01-01T10:00:00+02:00', '2024-01-01T08:00:00Z', '2024-01-01T08:00:00']);
  assert.deepEqual([r.first, r.last], ['2024-01-01T10:00:00+02:00', '2024-01-01T10:00:00+02:00']);
  r = await span(['2024-01-01T08:00:00Z', '2024-01-01T10:00:00+02:00']);
  assert.deepEqual([r.first, r.last], ['2024-01-01T08:00:00Z', '2024-01-01T08:00:00Z']);
  r = await span(['2024-01-01T00:00:00.999Z', '2024-01-01T00:00:00.001Z', '2024-01-01T00:00:00.5Z']);
  assert.deepEqual([r.first, r.last], ['2024-01-01T00:00:00.999Z', '2024-01-01T00:00:00.999Z']);
  r = await span(['2024-03-05T00:00:03Z', '2024-03-05T00:00:02Z', '2024-03-05T00:00:01Z']);
  assert.deepEqual([r.first, r.last], ['2024-03-05T00:00:01Z', '2024-03-05T00:00:03Z']);
  r = await span(['2024-01-31T23:59:59Z', '2024-02-01T00:00:00Z']);
  assert.deepEqual([r.first, r.last], ['2024-01-31T23:59:59Z', '2024-02-01T00:00:00Z']);
  r = await span(['2024-02-01T00:00:00Z', '2024-01-31T23:59:59Z']);
  assert.deepEqual([r.first, r.last], ['2024-01-31T23:59:59Z', '2024-02-01T00:00:00Z']);
  r = await span(['2024-12-31T23:59:59Z', '2025-01-01T00:00:00Z', '2023-06-15T12:00:00Z']);
  assert.deepEqual([r.first, r.last], ['2023-06-15T12:00:00Z', '2025-01-01T00:00:00Z']);
  r = await span(['2024-05-01T10:59:59Z', '2024-05-01T11:00:00Z']);
  assert.deepEqual([r.first, r.last], ['2024-05-01T10:59:59Z', '2024-05-01T11:00:00Z']);
  r = await span(['2024-05-01T10:00:59Z', '2024-05-01T10:01:00Z']);
  assert.deepEqual([r.first, r.last], ['2024-05-01T10:00:59Z', '2024-05-01T10:01:00Z']);
});

test('log_summary: primo istante valido dopo uno non valido', async () => {
  const r = await span(['2024-13-01T00:00:00Z', '2024-01-02T00:00:00Z', '2024-01-01T00:00:00Z']);
  assert.deepEqual(r, { first: '2024-01-01T00:00:00Z', last: '2024-01-02T00:00:00Z', invalid: 1 });
});

test('log_summary: validita di mese, giorno, ora, minuti e secondi', async () => {
  const bad = [
    '2024-00-10T00:00:00Z', '2024-13-10T00:00:00Z', '2024-01-00T00:00:00Z', '2023-02-29T00:00:00Z', '2024-02-30T00:00:00Z',
    '2024-04-31T00:00:00Z', '2024-01-32T00:00:00Z', '2024-01-10T24:00:00Z', '2024-01-10T00:60:00Z', '2024-01-10T00:00:60Z',
  ];
  for (const t of bad) assert.deepEqual(await span([t]), { first: null, last: null, invalid: 1 }, t);
  const good = ['2024-02-29T00:00:00Z', '2024-04-30T00:00:00Z', '2024-01-31T00:00:00Z', '2024-12-31T23:59:59Z', '2024-01-01T00:00:00Z', '2024-06-15T23:00:00Z', '2024-06-15T00:59:00Z'];
  for (const t of good) assert.deepEqual(await span([t]), { first: t, last: t, invalid: 0 }, t);
});

test('file_sections: 50 sezioni chiuse da end con righe finali restano complete', async () => {
  const r = { recipe: 'file_sections', path: 'a.md', start: '^#', end: '^/end' };
  const out = await run(mk({ 'a.md': '# x\n/end\n'.repeat(50) + 'tail\n' }), r);
  assert.equal(out.exitCode, 0, out.stdout);
  const v = JSON.parse(out.stdout);
  assert.equal(v.data.found, true);
  assert.equal(v.data.sections.length, 50);});

test('confini: grep_count limit, multi_grep MAX_WORK, file_headers 1000/1001, sezioni 50/51+', async () => {
  const g = mk({ 'a/x.txt': 'a\n', 'a/y.txt': 'a\n' });
  for (const limit of [2, 3, undefined]) {
    const a = { recipe: 'grep_count', pattern: 'a', glob: 'a/*.txt' };
    if (limit !== undefined) a.limit = limit;
    assert.equal((await val(g, a)).meta.truncated, false, String(limit));
  }
  const ten = Array.from({ length: 10 }, (_, i) => 'p' + i);
  const exact = {};
  for (let i = 0; i < 5; i += 1) exact[`a/${i}.txt`] = 'x\n'.repeat(100000);
  const okRun = await run(mk(exact), { recipe: 'multi_grep', patterns: ten, glob: 'a/*.txt' });
  assert.equal(okRun.exitCode, 0, okRun.stdout);
  exact['a/4.txt'] += 'x\n';
  const over = mk({ ...exact, 'a/5.txt': 'x\n'.repeat(100000) });
  const out = await run(over, { recipe: 'multi_grep', patterns: ten, glob: 'a/*.txt' });
  assert.equal(out.exitCode, EXIT.E_INCOMPLETE);
  assert.match(JSON.parse(out.stdout).error.message, /work_cap=1\)/);
  const many = {};
  for (let i = 0; i < 1000; i += 1) many[String(i).padStart(4, '0')] = 'x\n';
  const h = { recipe: 'file_headers', glob: '*' };
  assert.equal((await val(mk(many), h)).data.length, 1000);
  many['1000'] = 'x\n';
  const cap = await run(mk(many), h);
  assert.equal(cap.exitCode, EXIT.E_INCOMPLETE);
  assert.match(JSON.parse(cap.stdout).error.message, /list_cap=1\)/);
  const b = { recipe: 'file_sections', path: 'a.md', start: '^#' };
  for (const n of [51, 60]) {
    const s = await run(mk({ 'a.md': '# x\n'.repeat(n) }), b);
    assert.equal(s.exitCode, EXIT.E_INCOMPLETE, String(n));
    assert.match(JSON.parse(s.stdout).error.message, /section_cap=1\)/, String(n));
  }
});

test('multi_grep: un conteggio esattamente 1 mantiene il file, tutti zero lo scarta', async () => {
  const root = mk({ 'a/one.txt': 'foo\nzzz\n', 'a/none.txt': 'zzz\n' });
  const v = await val(root, { recipe: 'multi_grep', patterns: ['foo', 'bar'], glob: 'a/*.txt' });
  assert.deepEqual(v.data, [['a/one.txt', [1, 0]]]);
  const w = await val(root, { recipe: 'multi_grep', patterns: ['bar', 'foo'], glob: 'a/*.txt' });
  assert.deepEqual(w.data, [['a/one.txt', [0, 1]]]);
});

test('meta esatto di ogni ricetta', async () => {
  const root = mk({ 'a/x.txt': 'a\nb\n', 'a/y.txt': 'a\n', 'a/d.md': '# t\nuno\n', 'a/l.log': '2024-01-01T00:00:00Z INFO x\n' });
  const base = { complete: true, truncated: false, excluded: 0 };
  const list = [
    [{ recipe: 'file_stats', glob: 'a/*.txt' }, { ...base, unit: 'bytes', filesScanned: 2, units: { bytes: 'bytes', lines: 'lines', chars: 'codePoints' } }],
    [{ recipe: 'grep_count', pattern: 'a', glob: 'a/*.txt' }, { ...base, unit: 'matchingLines', filesScanned: 2, total: 2 }],
    [{ recipe: 'multi_grep', patterns: ['a'], glob: 'a/*.txt' }, { ...base, unit: 'matchingLinesPerPattern', filesScanned: 2 }],
    [{ recipe: 'file_headers', glob: 'a/*.txt' }, { ...base, unit: 'lines', filesScanned: 2 }],
    [{ recipe: 'file_sections', path: 'a/d.md', start: '^#' }, { ...base, unit: 'lines', filesScanned: 1 }],
    [{ recipe: 'log_summary', path: 'a/l.log', format: 'iso8601' }, { ...base, unit: 'entries', filesScanned: 1 }],
  ];
  for (const [req, meta] of list) assert.deepEqual((await val(root, req)).meta, meta, req.recipe);
});

test('log_summary e file_sections: con piu file nel glob legge solo il primo', async () => {
  const root = mk({ 'a/1.log': '2024-01-01T00:00:00Z INFO a\n', 'a/2.log': '2024-05-05T00:00:00Z ERROR b\n2024-05-06T00:00:00Z ERROR b\n' });
  const v = (await val(root, { recipe: 'log_summary', path: 'a/*.log', format: 'iso8601' })).data;
  assert.equal(v.entries, 1);
  assert.deepEqual(v.byLevel, { INFO: 1 });
  const s = mk({ 'a/1.md': '# uno\nx\n', 'a/2.md': '# due\ny\n# tre\n' });
  const r = (await val(s, { recipe: 'file_sections', path: 'a/*.md', start: '^#' })).data;
  assert.deepEqual(r.sections, [[2, ['x']]]);
});
