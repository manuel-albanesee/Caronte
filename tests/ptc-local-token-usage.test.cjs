'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const tu = require('../tools/ptc-local/token-usage.cjs');

const SCRIPT = path.join(__dirname, '..', 'tools', 'ptc-local', 'token-usage.cjs');
const usage = (i, cc, cr, o) => ({ input_tokens: i, cache_creation_input_tokens: cc, cache_read_input_tokens: cr, output_tokens: o });
const asst = (id, u, tools = [], extra = {}) => JSON.stringify({
  type: 'assistant', isSidechain: false, timestamp: '2026-01-01T00:00:00Z',
  message: { id, usage: u, content: tools.map((t) => ({ type: 'tool_use', id: t, name: 'Read' })) }, ...extra,
});
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tu-'));
const cli = (text, args = []) => {
  const f = path.join(tmp(), 't.jsonl');
  fs.writeFileSync(f, text);
  return spawnSync(process.execPath, [SCRIPT, f, ...args], { encoding: 'utf8' });
};

test('dedup per message.id con usage dall\'ultima riga e blocchi uniti', () => {
  const text = [asst('m1', usage(1, 0, 0, 1), ['a']), asst('m1', usage(5, 10, 20, 7), ['b'])].join('\n') + '\n\n';
  const reqs = tu.requests(tu.parseTranscript(text));
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].in, 35);
  assert.equal(reqs[0].out, 7);
  assert.deepEqual(reqs[0].toolUses.map((t) => t.id), ['a', 'b']);
});

test('billed su 3 richieste con inputEquivalent', () => {
  const text = [asst('m1', usage(10, 100, 1000, 5)), asst('m2', usage(20, 0, 2000, 6)), asst('m3', usage(1, 8, 3, 2))].join('\n');
  const b = tu.billed(tu.requests(tu.parseTranscript(text)));
  assert.deepEqual(b, { input: 31, cacheCreation: 108, cacheRead: 3003, output: 13, inputEquivalent: Math.round(31 + 135 + 300.3) });
  assert.equal(b.inputEquivalent, 466);
});

test('costo di gruppo con 2 tool_use nello stesso messaggio', () => {
  const text = [asst('m1', usage(10, 0, 90, 20), ['a', 'b']), asst('m2', usage(10, 0, 190, 5))].join('\n');
  const g = tu.toolCosts(tu.requests(tu.parseTranscript(text)));
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].toolUseIds, ['a', 'b']);
  assert.deepEqual(g[0].tools, ['Read', 'Read']);
  assert.equal(g[0].cost, 200 - 100 - 20);
  assert.equal(g[0].anomaly, undefined);
});

test('ultimo gruppo null e delta negativo con anomaly', () => {
  const text = [asst('m1', usage(100, 0, 0, 10), ['a']), asst('m2', usage(50, 0, 0, 10), ['b'])].join('\n');
  const g = tu.toolCosts(tu.requests(tu.parseTranscript(text)));
  assert.equal(g[0].cost, 50 - 100 - 10);
  assert.equal(g[0].anomaly, true);
  assert.equal(g[1].cost, null);
  assert.equal(g[1].anomaly, undefined);
});

test('sidechain escluso, finestra since/until e tool-use', () => {
  const at = (ts) => ({ timestamp: ts });
  const text = [
    asst('m1', usage(1, 0, 0, 1), ['a'], at('2026-01-01T00:00:00Z')),
    asst('m2', usage(100, 0, 0, 1), [], at('2026-01-02T00:00:00Z')),
    asst('m3', usage(7, 0, 0, 1), [], at('2026-01-03T00:00:00Z')),
    asst('s1', usage(999, 0, 0, 1), [], { isSidechain: true }),
    asst('noid', usage(1, 0, 0, 1)).replace('"id":"noid",', ''),
  ].join('\n');
  const all = tu.summarize(text);
  assert.equal(all.billed.input, 108);
  const win = tu.summarize(text, { since: '2026-01-02T00:00:00Z', until: '2026-01-02T12:00:00Z' });
  assert.equal(win.billed.input, 100);
  assert.equal(win.groups.length, 0);
  const w2 = tu.summarize(text, { until: '2026-01-01T12:00:00Z' });
  assert.equal(w2.groups.length, 1);
  assert.equal(w2.groups[0].cost, 100 - 1 - 1);
  assert.equal(tu.summarize(text, { toolUse: 'a' }).groups.length, 1);
  assert.equal(tu.summarize(text, { toolUse: 'zzz' }).groups.length, 0);
  assert.equal(tu.summarize(text, { toolUse: 'a' }).billed.input, 108);
});

test('errori: riga malformata e assistant senza usage, exit 2 via CLI', () => {
  assert.throws(() => tu.parseTranscript(asst('m1', usage(1, 0, 0, 1)) + '\n{rotto\n'), /riga 2/);
  assert.throws(() => tu.requests(tu.parseTranscript('\n' + JSON.stringify({ type: 'assistant', message: { id: 'm9' } }))), /riga 2/);
  const r1 = cli(asst('m1', usage(1, 0, 0, 1)) + '\n{rotto\n');
  assert.equal(r1.status, 2);
  assert.match(r1.stderr, /riga 2/);
  const r2 = cli(JSON.stringify({ type: 'assistant', message: { id: 'm9' } }) + '\n');
  assert.equal(r2.status, 2);
  assert.match(r2.stderr, /riga 1/);
  const r3 = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(r3.status, 2);
  const r4 = spawnSync(process.execPath, [SCRIPT, path.join(tmp(), 'assente.jsonl')], { encoding: 'utf8' });
  assert.equal(r4.status, 2);
});

test('CLI stampa JSON canonico deterministico', () => {
  const text = [asst('m1', usage(10, 0, 90, 20), ['a']), asst('m2', usage(10, 0, 190, 5))].join('\n');
  const a = cli(text), b = cli(text);
  assert.equal(a.status, 0);
  assert.equal(a.stdout, b.stdout);
  assert.equal(a.stdout.endsWith('\n'), true);
  const o = JSON.parse(a.stdout);
  assert.deepEqual(Object.keys(o), ['billed', 'groups']);
  assert.equal(o.groups[0].cost, 80);
  assert.equal(a.stdout, require('../tools/ptc-local/ptc-local.cjs').canonical(o) + '\n');
  const f = cli(text, ['--tool-use', 'a', '--since', '2025-01-01T00:00:00Z', '--until', '2027-01-01T00:00:00Z']);
  assert.equal(f.status, 0);
  assert.equal(JSON.parse(f.stdout).groups.length, 1);
  assert.equal(cli(text, ['--bogus']).status, 2);
  assert.equal(cli(text, ['--tool-use']).status, 2);
});

test('campi usage assenti valgono 0', () => {
  const text = JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 4 } } });
  const r = tu.requests(tu.parseTranscript(text))[0];
  assert.deepEqual([r.input, r.cacheCreation, r.cacheRead, r.output, r.in, r.out], [4, 0, 0, 0, 4, 0]);
});

test('usage null o non oggetto: errore con numero di riga', () => {
  for (const u of [null, 'abc', 5]) {
    const text = JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: u } });
    assert.throws(() => tu.requests(tu.parseTranscript('\n' + text)), /riga 2: .*usage/);
  }
});

test('toolBlocks ignora blocchi null e non tool_use', () => {
  const row = { type: 'assistant', message: { id: 'm1', usage: usage(1, 0, 0, 1), content: [null, { type: 'text', text: 'x' }, { type: 'tool_use', id: 'a', name: 'Read' }] } };
  assert.deepEqual(tu.requests(tu.parseTranscript(JSON.stringify(row)))[0].toolUses, [{ id: 'a', name: 'Read' }]);
  const noContent = { type: 'assistant', message: { id: 'm2', usage: usage(1, 0, 0, 1) } };
  assert.deepEqual(tu.requests(tu.parseTranscript(JSON.stringify(noContent)))[0].toolUses, []);
});

test('costo esattamente 0 non e anomalia, costo -1 si', () => {
  const zero = [asst('m1', usage(10, 0, 0, 5), ['a']), asst('m2', usage(15, 0, 0, 1))].join('\n');
  const g0 = tu.toolCosts(tu.requests(tu.parseTranscript(zero)))[0];
  assert.equal(g0.cost, 0);
  assert.equal('anomaly' in g0, false);
  const neg = [asst('m1', usage(10, 0, 0, 5), ['a']), asst('m2', usage(14, 0, 0, 1))].join('\n');
  const g1 = tu.toolCosts(tu.requests(tu.parseTranscript(neg)))[0];
  assert.equal(g1.cost, -1);
  assert.equal(g1.anomaly, true);
});

test('finestra: bordi inclusi, una sola soglia, timestamp non valido', () => {
  const rows = ['2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z'].map((ts, i) =>
    asst('m' + i, usage(10 ** i, 0, 0, 1), [], { timestamp: ts }));
  const text = rows.join('\n');
  const inp = (o) => tu.summarize(text, o).billed.input;
  assert.equal(inp({ since: '2026-01-02T00:00:00Z' }), 110);
  assert.equal(inp({ until: '2026-01-02T00:00:00Z' }), 11);
  assert.equal(inp({ since: '2026-01-02T00:00:00Z', until: '2026-01-02T00:00:00Z' }), 10);
  assert.equal(inp({}), 111);
  const bad = text + '\n' + asst('mx', usage(1000, 0, 0, 1), [], { timestamp: 'non-una-data' }) + '\n' + asst('my', usage(10000, 0, 0, 1)).replace('"timestamp":"2026-01-01T00:00:00Z",', '');
  assert.equal(inp.call(null, {}), 111);
  assert.equal(tu.summarize(bad, {}).billed.input, 11111);
  assert.equal(tu.summarize(bad, { since: '2000-01-01T00:00:00Z' }).billed.input, 111);
  assert.equal(tu.summarize(bad, { until: '2100-01-01T00:00:00Z' }).billed.input, 111);
});

test('parseArgs: flag sconosciuto prima del file e secondo posizionale', () => {
  assert.throws(() => tu.parseArgs(['--bogus', 'f.jsonl']), /non valido/);
  assert.throws(() => tu.parseArgs(['f.jsonl', 'g.jsonl']), /non valido/);
  assert.deepEqual(tu.parseArgs(['f.jsonl', '--since', 'x']), { file: 'f.jsonl', opts: { since: 'x' } });
});
