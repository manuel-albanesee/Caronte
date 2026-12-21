'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { RECIPES } = require('../tools/ptc-local/recipes.cjs');
const idx = require('../tools/ptc-local/recipe-index.cjs');

const ALL = ['config_compare', 'dependency_scan', 'duplicate_detection', 'file_headers', 'file_sections', 'file_stats', 'grep_count', 'grep_rank', 'icm_summary', 'json_extract', 'log_summary', 'multi_grep', 'project_inventory', 'symbol_refs'];
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'ptc-v3', 'recipe-queries.json'), 'utf8'));
const withTimer = () => {
  const t = { fired: null, cleared: 0, set(fn) { t.fired = fn; return 1; }, clear() { t.cleared += 1; } };
  return t;
};
const spy = (resp) => { const f = (q) => { f.calls += 1; return typeof resp === 'function' ? resp(q) : resp; }; f.calls = 0; return f; };
const currentVersion = () => idx.indexVersion(idx.buildCards(RECIPES));

// ---- Registri sintetici per asserzioni esatte (kill dei mutanti) ----------
const mk = (id, o = {}) => ({
  id, revision: 1, access: 'read', description: 'd', args: o.args || ['pattern'],
  card: {
    it: { intents: o.intents || [], keywords: o.keywords || [] },
    en: { intents: o.enIntents || [], keywords: o.enKeywords || [] },
    negatives: o.negatives || [], required: [],
  },
});
const reg = (...rs) => Object.fromEntries(rs.map((r) => [r.id, r]));
const NAT = (reason, tool) => (tool ? { choice: 'native', reason, tool, source: 'local', bytes: 0 } : { choice: 'native', reason, source: 'local', bytes: 0 });

test('M cmpStr esatto e ordine con prefissi comuni', () => {
  assert.strictEqual(idx.cmpStr('a', 'b'), -1);
  assert.strictEqual(idx.cmpStr('b', 'a'), 1);
  assert.strictEqual(idx.cmpStr('a', 'a'), 0);
  const cards = idx.buildCards(reg(mk('ab', { intents: ['q'] }), mk('abc', { intents: ['q'] })));
  assert.deepStrictEqual(cards.map((c) => c.id + c.lang), ['abcen', 'abcit', 'aben', 'abit']);
});

test('M versione indice canonica con oggetti e array annidati', () => {
  const a = idx.indexVersion([{ b: 1, a: { y: 1, x: [1, 2] } }]);
  assert.strictEqual(a, idx.indexVersion([{ a: { x: [1, 2], y: 1 }, b: 1 }]));
  assert.notStrictEqual(a, idx.indexVersion([{ b: 1, a: { y: 1, x: [1, 3] } }]));
  assert.notStrictEqual(a, idx.indexVersion([{ b: 1, a: { y: 2, x: [1, 2] } }]));
  assert.match(idx.indexVersion([{ a: null }]), /^[0-9a-f]{64}$/);
});

test('M promptText esatto e byte UTF-8 dichiarati', () => {
  const r = { ...mk('x', { intents: ['zeta'], enIntents: ['caffè', 'two'], args: ['a', 'b'] }), revision: 3, description: 'desc' };
  const text = 'x r3 [read] desc\nargs: a, b\nex: caffè';
  assert.strictEqual(idx.promptText(r), text);
  const out = idx.resolveLocal('zeta', { registry: { x: r } });
  assert.strictEqual(out.bytes, Buffer.byteLength(text, 'utf8'));
  assert.strictEqual(out.bytes, text.length + 1);
});

test('M hasPhrase: vuota, intera, in coda, piu lunga', () => {
  assert.strictEqual(idx.hasPhrase(['a', 'b'], []), false);
  assert.strictEqual(idx.hasPhrase(['a', 'b'], ['a', 'b']), true);
  assert.strictEqual(idx.hasPhrase(['a', 'b', 'c'], ['b', 'c']), true);
  assert.strictEqual(idx.hasPhrase(['a', 'b'], ['a', 'b', 'c']), false);
  assert.strictEqual(idx.hasPhrase([], ['a']), false);
});

test('M negazione: resto dopo il verbo, in coda e in mezzo', () => {
  const registry = reg(mk('x', { intents: ['cerca zeta'] }));
  for (const q of ['non cerca apri', 'do not cerca apri', 'don t cerca apri', 'please non cerca apri', 'mai cerca apri', 'never cerca apri']) {
    assert.deepStrictEqual(idx.resolveLocal(q, { registry }), NAT('negated', 'Read'), q);
  }
  assert.deepStrictEqual(idx.resolveLocal('non cerca', { registry }), NAT('negated'));
  assert.deepStrictEqual(idx.resolveLocal('non apri', { registry }), NAT('fsr_missing', 'Read'));
});

test('M lettura diretta richiede parola riga e numero', () => {
  const registry = reg(mk('x', { intents: ['zeta'] }));
  assert.deepStrictEqual(idx.resolveLocal('apri la riga', { registry }), NAT('fsr_missing', 'Read'));
  assert.deepStrictEqual(idx.resolveLocal('apri 12', { registry }), NAT('fsr_missing', 'Read'));
  assert.deepStrictEqual(idx.resolveLocal('Apri la riga 12 di x', { registry }), NAT('no_match', 'Read'));
  assert.deepStrictEqual(idx.resolveLocal('open line 3', { registry }), NAT('no_match', 'Read'));
});

test('M unita: occorrenze, stessa riga, righe', () => {
  const registry = reg(mk('u', { intents: ['zeta'], args: ['pattern', 'unit'] }));
  const args = (q) => idx.resolveLocal(q, { registry }).args;
  assert.deepStrictEqual(args('zeta occorrenze'), { unit: 'occurrences' });
  assert.deepStrictEqual(args('zeta occurrence'), { unit: 'occurrences' });
  assert.deepStrictEqual(args('zeta stessa riga'), { unit: 'occurrences' });
  assert.deepStrictEqual(args('zeta same line'), { unit: 'occurrences' });
  assert.deepStrictEqual(args('zeta line'), { unit: 'lines' });
  assert.deepStrictEqual(args('zeta righe'), { unit: 'lines' });
  assert.deepStrictEqual(args('zeta riga'), { unit: 'lines' });
  assert.deepStrictEqual(args('zeta stessa'), {});
  assert.deepStrictEqual(args('zeta'), {});
});

test('M unit_mismatch solo senza arg unit e senza menzione nella scheda', () => {
  const noUnit = reg(mk('x', { intents: ['zeta'], args: ['a'] }));
  assert.deepStrictEqual(idx.resolveLocal('zeta occorrenze', { registry: noUnit }), NAT('unit_mismatch', 'Grep'));
  const withUnit = reg(mk('x', { intents: ['zeta'], args: ['a', 'unit'] }));
  const w = idx.resolveLocal('zeta occorrenze', { registry: withUnit });
  assert.strictEqual(w.reason, 'match');
  assert.deepStrictEqual(w.args, { unit: 'occurrences' });
  const mentions = reg(mk('x', { intents: ['zeta'], keywords: ['occorrenze'], args: ['a'] }));
  const m = idx.resolveLocal('zeta occorrenze', { registry: mentions });
  assert.strictEqual(m.reason, 'match');
  assert.deepStrictEqual(m.args, {});
});

test('M ambiguita e soglia esatte', () => {
  const x = { intents: ['i1'], keywords: ['k1'] };
  const amb = reg(mk('x', x), mk('y', { keywords: ['k2', 'k3'] }));
  assert.deepStrictEqual(idx.resolveLocal('i1 k1 k2 k3', { registry: amb }), NAT('ambiguous'));
  const eq = reg(mk('x', x), mk('y', { intents: ['i2'] }));
  assert.strictEqual(idx.resolveLocal('i1 k1 i2', { registry: eq }).recipeId, 'x');
  const far = reg(mk('x', x), mk('y', { keywords: ['k2'] }));
  assert.strictEqual(idx.resolveLocal('i1 k1 k2', { registry: far }).recipeId, 'x');
  const thr = reg(mk('x', { intents: ['zeta'], keywords: ['kk'] }));
  assert.strictEqual(idx.resolveLocal('zeta', { registry: thr }).recipeId, 'x');
  assert.deepStrictEqual(idx.resolveLocal('kk', { registry: thr }), NAT('fsr_missing'));
});

test('M bloccato da allowed: not_allowed o unit_mismatch', () => {
  const withUnit = reg(mk('x', { intents: ['zeta'], args: ['a', 'unit'] }), mk('y', { intents: ['other'] }));
  const allowed = new Set(['y']);
  assert.deepStrictEqual(idx.resolveLocal('zeta occorrenze', { registry: withUnit, allowed }), NAT('unit_mismatch'));
  assert.deepStrictEqual(idx.resolveLocal('zeta', { registry: withUnit, allowed }), NAT('not_allowed'));
  const noUnit = reg(mk('x', { intents: ['zeta'], args: ['a'] }), mk('y', { intents: ['other'] }));
  assert.deepStrictEqual(idx.resolveLocal('zeta occorrenze', { registry: noUnit, allowed }), NAT('not_allowed'));
});

test('M risposta FSR non valida: no_match', async () => {
  const registry = reg(mk('x', { intents: ['zeta'] }));
  for (const bad of [null, 'x', 42]) {
    const out = await idx.resolve('zzz qqq', { registry, fsr: () => bad, timer: withTimer() });
    assert.deepStrictEqual(out, NAT('no_match'), String(bad));
  }
});

test('M timeout: default 800 ms e 0 esplicito', async () => {
  const registry = reg(mk('x', { intents: ['zeta'] }));
  const seen = [];
  const timer = { set(fn, ms) { seen.push(ms); return 1; }, clear() {} };
  await idx.resolve('zzz', { registry, fsr: () => null, timer });
  await idx.resolve('zzz', { registry, fsr: () => null, timer, timeoutMs: 0 });
  assert.deepStrictEqual(seen, [idx.DEFAULT_TIMEOUT_MS, 0]);
  assert.strictEqual(idx.DEFAULT_TIMEOUT_MS, 800);
});

test('M evaluate: vuoto e solo nativi danno zeri', () => {
  const zeros = { top1Precision: { num: 0, den: 0 }, recall: { num: 0, den: 0 }, falsePositives: 0, bytesInjected: 0, bytesMax: 0 };
  assert.deepStrictEqual(idx.evaluate([]), { n: 0, eligible: 0, ...zeros });
  const registry = reg(mk('x', { intents: ['zeta'] }));
  assert.deepStrictEqual(idx.evaluate([{ query: 'kk', expected: { choice: 'native' } }], { registry }), { n: 1, eligible: 0, ...zeros });
});

test('C0 catalogo esatto e schede complete (T23 catalogo)', () => {
  assert.deepStrictEqual(Object.keys(RECIPES).sort(), ALL);
  for (const id of ALL) {
    const r = RECIPES[id];
    assert.strictEqual(r.revision, 1);
    assert.strictEqual(r.access, 'read');
    for (const q of r.card.required) assert.ok(r.args.includes(q), `${id}.${q}`);
    for (const l of ['it', 'en']) {
      assert.ok(r.card[l].intents.length > 0, `${id} ${l} intents`);
      assert.ok(r.card[l].keywords.length > 0, `${id} ${l} keywords`);
    }
  }
});

test('C1 indice: 28 schede ordinate e versione deterministica', () => {
  const cards = idx.buildCards(RECIPES);
  assert.strictEqual(cards.length, 28);
  const keys = cards.map((c) => c.id + c.lang);
  assert.deepStrictEqual(keys, [...keys].sort());
  assert.deepStrictEqual(Object.keys(cards[0]), ['id', 'revision', 'lang', 'intents', 'keywords', 'negatives', 'required']);
  assert.strictEqual(idx.indexVersion(cards), idx.indexVersion(idx.buildCards(RECIPES)));
  assert.match(idx.indexVersion(cards), /^[0-9a-f]{64}$/);
});

test('C1 la versione cambia con una keyword o una revisione', () => {
  const base = currentVersion();
  const mutated = JSON.parse(JSON.stringify(RECIPES));
  mutated.grep_rank.card.en.keywords.push('zzz');
  assert.notStrictEqual(idx.indexVersion(idx.buildCards(mutated)), base);
  const rev = JSON.parse(JSON.stringify(RECIPES));
  rev.grep_rank.revision = 2;
  assert.notStrictEqual(idx.indexVersion(idx.buildCards(rev)), base);
});

test('C2 allowed filtra prima del ranking; vuoto = nativo', () => {
  const q = 'Classifica i file per righe con TODO';
  const r = idx.resolveLocal(q, { allowed: new Set(['grep_rank']) });
  assert.strictEqual(r.recipeId, 'grep_rank');
  const none = idx.resolveLocal(q, { allowed: new Set() });
  assert.deepStrictEqual(none, { choice: 'native', reason: 'not_allowed', source: 'local', bytes: 0 });
  const other = idx.resolveLocal(q, { allowed: new Set(['file_stats']) });
  assert.strictEqual(other.choice, 'native');
  assert.strictEqual(other.reason, 'not_allowed');
});

test('C3 soglia e margine: confini', () => {
  assert.strictEqual(idx.THRESHOLD, 3);
  assert.strictEqual(idx.MARGIN, 2);
  const mk = (kw) => ({ x: { id: 'x', revision: 1, access: 'read', args: ['a'], description: 'd', card: { it: { intents: [], keywords: kw }, en: { intents: ['zeta'], keywords: [] }, negatives: [], required: [] } } });
  const reg = mk(['alfa']);
  // 3 = soglia (intent) -> recipe
  assert.strictEqual(idx.resolveLocal('zeta', { registry: reg }).choice, 'recipe');
  // 2 = soglia-1 (solo keyword) -> nativo
  assert.strictEqual(idx.resolveLocal('alfa', { registry: reg }).choice, 'native');
  // margine: 5 vs 3 passa (gap = 2), 5 vs 4 ambiguo (gap = 1)
  const two = (kwY) => ({
    x: { id: 'x', revision: 1, access: 'read', args: [], description: 'd', card: { it: { intents: ['zeta'], keywords: ['alfa'] }, en: { intents: [], keywords: [] }, negatives: [], required: [] } },
    y: { id: 'y', revision: 1, access: 'read', args: [], description: 'd', card: { it: { intents: kwY.i, keywords: kwY.k }, en: { intents: [], keywords: [] }, negatives: [], required: [] } },
  });
  assert.strictEqual(idx.resolveLocal('zeta alfa', { registry: two({ i: ['zeta'], k: [] }) }).choice, 'recipe');
  const amb = idx.resolveLocal('zeta alfa', { registry: two({ i: ['zeta'], k: ['alfa'] }) });
  assert.strictEqual(amb.reason, 'ambiguous');
  assert.strictEqual(amb.choice, 'native');
});

test('C4 esempio 1: Read diretto, FSR mai chiamato', async () => {
  const f = spy({});
  const r = await idx.resolve('Apri la riga 12 di router.cjs', { fsr: f });
  assert.deepStrictEqual(r, { choice: 'native', tool: 'Read', reason: 'no_match', source: 'local', bytes: 0 });
  assert.strictEqual(f.calls, 0);
});

test('C5 esempio 2: grep_rank', () => {
  const r = idx.resolveLocal('Classifica i file per righe con TODO');
  assert.strictEqual(r.choice, 'recipe');
  assert.strictEqual(r.recipeId, 'grep_rank');
  assert.strictEqual(r.revision, 1);
  assert.deepStrictEqual(r.args, {});
  assert.strictEqual(r.reason, 'match');
  assert.strictEqual(r.source, 'local');
  assert.strictEqual(r.bytes, Buffer.byteLength(idx.promptText(RECIPES.grep_rank), 'utf8'));
});

test('C5 esempio 3: occorrenze mai righe', () => {
  const r = idx.resolveLocal('Conta tutte le occorrenze, comprese quelle sulla stessa riga');
  assert.strictEqual(r.recipeId, 'grep_count');
  assert.deepStrictEqual(r.args, { unit: 'occurrences' });
  assert.strictEqual(r.reason, 'match');
});

test('C5 esempio 3b: unita non supportata o ricetta non ammessa', () => {
  const r = idx.resolveLocal('Conta le occorrenze', { allowed: new Set(['file_stats']) });
  assert.strictEqual(r.choice, 'native');
  assert.strictEqual(r.reason, 'unit_mismatch');
});

test('C5 esempio 4: negazione', () => {
  const r = idx.resolveLocal('Non classificare, mostrami la prima corrispondenza');
  assert.deepStrictEqual(r, { choice: 'native', tool: 'Grep', reason: 'negated', source: 'local', bytes: 0 });
  assert.strictEqual(idx.resolveLocal('Do not rank the files, show me the first match').reason, 'negated');
});

test('C5 esempio 5: write_split resta lettura', () => {
  const r = idx.resolveLocal('Confronta le configurazioni e correggile');
  assert.strictEqual(r.choice, 'recipe');
  assert.strictEqual(r.recipeId, 'config_compare');
  assert.strictEqual(r.reason, 'write_split');
  assert.strictEqual(r.followUp, 'Edit');
  assert.strictEqual(RECIPES.config_compare.access, 'read');
});

test('T23 FSR assente', async () => {
  const r = await idx.resolve('Spiegami cosa fa questa funzione');
  assert.deepStrictEqual(r, { choice: 'native', reason: 'fsr_missing', source: 'local', bytes: 0 });
});

test('T23 FSR risposta valida e ammessa', async () => {
  const f = spy({ id: 'file_stats', revision: 1, indexVersion: currentVersion() });
  const r = await idx.resolve('zzz qqq', { fsr: f, timer: withTimer() });
  assert.strictEqual(f.calls, 1);
  assert.strictEqual(r.choice, 'recipe');
  assert.strictEqual(r.recipeId, 'file_stats');
  assert.strictEqual(r.source, 'fsr');
});

test('T23 FSR timeout deterministico', async () => {
  const t = withTimer();
  const f = spy(() => new Promise(() => {}));
  const p = idx.resolve('zzz qqq', { fsr: f, timer: t, timeoutMs: 50 });
  await new Promise((res) => setImmediate(res));
  t.fired();
  assert.deepStrictEqual(await p, { choice: 'native', reason: 'fsr_timeout', source: 'local', bytes: 0 });
  assert.strictEqual(f.calls, 1);
});

test('T23 indice obsoleto, id obsoleto, revisione errata, non ammesso', async () => {
  const v = currentVersion();
  const run = (resp, allowed) => idx.resolve('zzz qqq', { fsr: spy(resp), timer: withTimer(), allowed });
  assert.strictEqual((await run({ id: 'file_stats', revision: 1, indexVersion: 'old' })).reason, 'fsr_stale_index');
  assert.strictEqual((await run({ id: 'ghost', revision: 1, indexVersion: v })).reason, 'fsr_obsolete_id');
  assert.strictEqual((await run({ id: 'file_stats', revision: 9, indexVersion: v })).reason, 'fsr_obsolete_id');
  assert.strictEqual((await run({ id: 'file_stats', revision: 1, indexVersion: v }, new Set(['grep_rank']))).reason, 'not_allowed');
});

test('T23 FSR non interpellato se il locale trova una ricetta', async () => {
  const f = spy({});
  const r = await idx.resolve('Trova i file duplicati', { fsr: f });
  assert.strictEqual(r.recipeId, 'duplicate_detection');
  assert.strictEqual(f.calls, 0);
});

test('C6 fixture: 14 ricette coperte, >=40 voci, gruppi separati', () => {
  assert.ok(fixture.items.length >= 40);
  const ids = new Set(fixture.items.filter((i) => i.expected.recipeId).map((i) => i.expected.recipeId));
  assert.deepStrictEqual([...ids].sort(), ALL);
  const dev = new Set(fixture.items.filter((i) => i.set === 'dev').map((i) => i.group));
  const tst = new Set(fixture.items.filter((i) => i.set === 'test').map((i) => i.group));
  for (const g of dev) assert.ok(!tst.has(g), g);
  for (const q of ['Apri la riga 12 di router.cjs', 'Classifica i file per righe con TODO', 'Conta tutte le occorrenze, comprese quelle sulla stessa riga', 'Non classificare, mostrami la prima corrispondenza', 'Confronta le configurazioni e correggile']) {
    assert.ok(fixture.items.some((i) => i.set === 'test' && i.query === q), q);
  }
});

test('C7 evaluate: mini-fixture con valori esatti', () => {
  const items = [
    { query: 'Classifica i file per righe con TODO', expected: { choice: 'recipe', recipeId: 'grep_rank' } },
    { query: 'Trova i file duplicati', expected: { choice: 'recipe', recipeId: 'file_stats' } },
    { query: 'Spiegami cosa fa questa funzione', expected: { choice: 'recipe', recipeId: 'grep_rank' } },
    { query: 'Mostra le statistiche dei file', expected: { choice: 'native' } },
  ];
  const m = idx.evaluate(items);
  const b = (id) => Buffer.byteLength(idx.promptText(RECIPES[id]), 'utf8');
  assert.deepStrictEqual(m, {
    n: 4, eligible: 3,
    top1Precision: { num: 1, den: 3 },
    recall: { num: 1, den: 3 },
    falsePositives: 1,
    bytesInjected: b('grep_rank') + b('duplicate_detection') + b('file_stats'),
    bytesMax: Math.max(b('grep_rank'), b('duplicate_detection'), b('file_stats')),
  });
});

test('C7 metriche sul test set: nessun falso positivo e precisione minima', () => {
  const items = fixture.items.filter((i) => i.set === 'test');
  const m = idx.evaluate(items);
  assert.strictEqual(m.falsePositives, 0);
  assert.ok(m.top1Precision.num * idx.MIN_TOP1_PRECISION.den >= idx.MIN_TOP1_PRECISION.num * m.top1Precision.den, JSON.stringify(m));
});

test('C8 nessun child_process ne fastskillretrieval nel modulo', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'ptc-local', 'recipe-index.cjs'), 'utf8');
  assert.ok(!/child_process/.test(src));
  assert.ok(!/fastskillretrieval/i.test(src.replace(/\/\/.*$/gm, '')));
});
