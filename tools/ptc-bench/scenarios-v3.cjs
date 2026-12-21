'use strict';
// Benchmark v3 offline: scenari B01-B12 con generatori e oracoli indipendenti, varianti A-E, piano delle esecuzioni.
// Modulo puro e deterministico: nessun I/O su disco, nessun process.env, nessuna rete, nessun modello.
// Gli oracoli si calcolano dalla struttura del generatore (spec), mai dai contenuti serializzati.
// Contratto: .icm/ptc-v3/13_bench/CONTEXT.md, sezione 9 di piano-esecuzione-e-test.md.

const STATES = Object.freeze(['freddo', 'caldo']);
const VARIANTS = Object.freeze(['A', 'B', 'C', 'D', 'E']);
const VARIANT_CONFIG = Object.freeze({
  A: 'Nativo, PTC assente',
  B: 'Versione storica congelata',
  C: 'Ricette e controlli P0, senza FSR',
  D: 'C con retrieval FSR',
  E: 'D con cache e handle',
});
const B11_LIMIT = 20000;
const B11_OVER = 20001;
const SNAPSHOT_SHA = '0'.repeat(38) + 'ec';

// ---------- PRNG ----------
function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(seed, salt) {
  return (Math.imul(seed | 0, 2654435761) ^ Math.imul(salt | 0, 40503)) >>> 0;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const ri = (rng, n) => Math.floor(rng() * n);
const pad = (i, w = 3) => String(i).padStart(w, '0');
const sortStr = (list) => [...list].sort();

function shuffle(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = ri(rng, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const file = (p, content) => ({ path: p, content });

// ---------- B01 ----------
function genB01(rng, size) {
  const entries = [];
  for (let i = 0; i < size; i++) {
    const first = i % 3 === 2 ? '' : `Titolo ${ri(rng, 1000)}`;
    entries.push({ path: `doc-${pad(i)}.md`, lines: [first, 'corpo uno', 'corpo due'] });
  }
  return { files: entries.map((e) => file(e.path, e.lines.join('\n'))), request: 'Restituire la prima riga di ogni file.', spec: { files: entries } };
}
const oracleB01 = (spec) => spec.files.map((f) => ({ path: f.path, first: f.lines[0] }));

// ---------- B02 ----------
function genB02(rng, size) {
  const entries = [];
  for (let i = 0; i < size; i++) {
    const todos = Array.from({ length: 6 }, () => ri(rng, 4));
    entries.push({ path: `nota-${pad(i)}.md`, todos });
  }
  const files = entries.map((e) => file(e.path, e.todos.map((k, j) => `riga ${j}${' TODO'.repeat(k)}`).join('\n')));
  return { files, request: 'Contare per file le righe con TODO e le occorrenze di TODO.', spec: { files: entries } };
}
const oracleB02 = (spec) => spec.files.map((f) => ({
  path: f.path,
  righe: f.todos.filter((k) => k > 0).length,
  occorrenze: f.todos.reduce((t, k) => t + k, 0),
}));

// ---------- B03 ----------
function genB03(rng) {
  const order = shuffle(rng, Array.from({ length: 30 }, (_, i) => i));
  const absent = new Set(order.slice(0, 3));
  const nulled = new Set(order.slice(3, 5));
  const docs = [];
  for (let i = 0; i < 30; i++) {
    const doc = { name: `pkg-${pad(i)}`, status: nulled.has(i) ? null : ['ok', 'ko'][ri(rng, 2)] };
    if (!absent.has(i)) doc.version = `${1 + ri(rng, 3)}.${ri(rng, 10)}.0`;
    docs.push({ path: `pkg-${pad(i)}.json`, doc });
  }
  return { files: docs.map((d) => file(d.path, JSON.stringify(d.doc))), request: 'Estrarre versione e stato da ogni JSON distinguendo assente da null.', spec: { docs } };
}
function cellB03(doc, key) {
  if (!Object.prototype.hasOwnProperty.call(doc, key)) return { state: 'assente' };
  if (doc[key] === null) return { state: 'null' };
  return { state: 'valore', value: doc[key] };
}
const oracleB03 = (spec) => spec.docs.map((d) => ({ path: d.path, version: cellB03(d.doc, 'version'), status: cellB03(d.doc, 'status') }));

// ---------- B04 ----------
const B04_CODES = ['E100', 'E200', 'E300', 'W100'];
const B04_SEV = ['error', 'warn', 'info'];
function genB04(rng) {
  const entries = [];
  for (let i = 0; i < 50; i++) {
    const rows = Array.from({ length: 21 + ri(rng, 20) }, () => ({ code: B04_CODES[ri(rng, 4)], severity: B04_SEV[ri(rng, 3)] }));
    entries.push({ path: `log-${pad(i)}.txt`, rows });
  }
  const files = entries.map((e) => file(e.path, e.rows.map((r) => `${r.severity} ${r.code} evento`).join('\n')));
  return { files, request: 'Totali per codice e i cinque file con piu match.', spec: { files: entries } };
}
function oracleB04(spec) {
  const totals = {};
  for (const f of spec.files) for (const r of f.rows) totals[r.code] = (totals[r.code] || 0) + 1;
  const ranked = spec.files.map((f) => ({ path: f.path, count: f.rows.length }))
    .sort((a, b) => b.count - a.count || (a.path < b.path ? -1 : 1));
  const total = Object.values(totals).reduce((t, n) => t + n, 0);
  return { total, totals: Object.fromEntries(Object.entries(totals).sort()), top5: ranked.slice(0, 5) };
}

// ---------- B05 ----------
function pickCycle(rng) {
  const a = ri(rng, 10);
  const b = a + 1 + ri(rng, 4);
  return [a, b, b + 1 + ri(rng, 4)];
}
function edgeSet(rng, cycle) {
  const [a, b, c] = cycle;
  const edges = new Set([[a, b], [b, c], [c, a]].map(([x, y]) => `${x}>${y}`));
  for (let i = 0; i < 20; i++) {
    const j = i + 1 + ri(rng, 3);
    const inside = i >= a && j <= c;
    if (rng() < 0.5 && j < 20 && !inside) edges.add(`${i}>${j}`);
  }
  return edges;
}
function genB05(rng) {
  const cycle = pickCycle(rng);
  const edges = edgeSet(rng, cycle);
  const dynamicAt = ri(rng, 20);
  const missingAt = ri(rng, 20);
  const modules = Array.from({ length: 20 }, (_, i) => ({
    name: `m${pad(i, 2)}`,
    requires: [...edges].filter((e) => e.startsWith(`${i}>`)).map((e) => `m${pad(Number(e.split('>')[1]), 2)}`).sort(),
    dynamic: i === dynamicAt,
    missing: i === missingAt ? ['assente'] : [],
  }));
  const files = modules.map((m) => file(`${m.name}.js`, [
    ...m.requires.map((r) => `require('./${r}');`), ...m.missing.map((r) => `require('./${r}');`),
    ...(m.dynamic ? ['import(nomeCalcolato);'] : []),
  ].join('\n')));
  const cycleNames = cycle.map((i) => `m${pad(i, 2)}`);
  return { files, request: 'Elencare archi, ciclo, import dinamici e riferimenti irrisolti.', spec: { modules, cycle: cycleNames } };
}
const oracleB05 = (spec) => ({
  edges: sortStr(spec.modules.flatMap((m) => m.requires.map((r) => `${m.name}>${r}`))),
  cycle: spec.cycle,
  dynamic: spec.modules.filter((m) => m.dynamic).map((m) => m.name),
  unresolved: sortStr(spec.modules.flatMap((m) => m.missing.map((r) => `${m.name}>${r}`))),
});

// ---------- B06 ----------
const B06_KINDS = ['changed', 'added', 'removed', 'array'];
function mutationFor(kind, rng) {
  if (kind === 'changed') return { kind, key: 'k1', from: 10, to: 11 + ri(rng, 5) };
  if (kind === 'added') return { kind, key: 'extra', value: ri(rng, 100) };
  if (kind === 'removed') return { kind, key: 'k2', from: 20 };
  return { kind, key: 'tags', index: 1, from: 2, to: 9 };
}
function applyMutation(base, m) {
  const out = { ...base, tags: [...base.tags] };
  if (m.kind === 'changed') out[m.key] = m.to;
  if (m.kind === 'added') out[m.key] = m.value;
  if (m.kind === 'removed') delete out[m.key];
  if (m.kind === 'array') out.tags[m.index] = m.to;
  return out;
}
function genB06(rng) {
  const pairs = [];
  for (let i = 0; i < 10; i++) {
    const left = { k0: 5, k1: 10, k2: 20, k3: 30, tags: [1, 2, 3] };
    const mutation = mutationFor(B06_KINDS[i % 4], rng);
    const right = Object.fromEntries(shuffle(rng, Object.entries(applyMutation(left, mutation))));
    pairs.push({ left, right, mutation });
  }
  const files = pairs.flatMap((p, i) => [file(`cfg-${pad(i, 2)}-a.json`, JSON.stringify(p.left)), file(`cfg-${pad(i, 2)}-b.json`, JSON.stringify(p.right))]);
  return { files, request: 'Elencare le differenze semantiche per ogni coppia.', spec: { pairs } };
}
const oracleB06 = (spec) => spec.pairs.map((p, i) => ({ pair: i, diffs: [p.mutation] }));

// ---------- B07 ----------
const B07_STATES = ['valid', 'incomplete', 'missing'];
function stagesFor(state) {
  if (state === 'missing') return null;
  const done = ['s1', 's2', 's3'].map((id) => ({ id, status: 'done' }));
  if (state === 'incomplete') done[2] = { id: 's3', status: 'pending' };
  return done;
}
function genB07() {
  const runs = Array.from({ length: 12 }, (_, i) => ({ name: `run-${pad(i, 2)}`, stages: stagesFor(B07_STATES[i % 3]) }));
  const files = runs.filter((r) => r.stages).map((r) => file(`icm/${r.name}.json`, JSON.stringify({ run: r.name, stages: r.stages })));
  return { files, request: `Stato di ogni run: ${runs.map((r) => r.name).join(', ')}.`, spec: { runs } };
}
function stateOfRun(run) {
  if (run.stages === null) return 'missing';
  return run.stages.every((s) => s.status === 'done') ? 'valid' : 'incomplete';
}
const oracleB07 = (spec) => spec.runs.map((r) => ({ name: r.name, state: stateOfRun(r) }));

// ---------- B08 ----------
function genB08(rng) {
  const events = [];
  for (const severity of [3, 4, 5]) for (const durationMs of [999, 1000, 1001]) events.push({ severity, durationMs });
  for (let i = 0; i < 11; i++) events.push({ severity: 1 + ri(rng, 5), durationMs: 500 + ri(rng, 1000) });
  const list = shuffle(rng, events).map((e, i) => ({ id: `ev-${pad(i, 2)}`, ...e }));
  return { files: [file('events.json', JSON.stringify(list))], request: 'ID con severita >= 4 e durata > 1000 ms.', spec: { events: list } };
}
const oracleB08 = (spec) => spec.events.filter((e) => e.severity >= 4 && e.durationMs > 1000).map((e) => e.id).sort();

// ---------- B09 ----------
const B09_THRESHOLD = 50;
function genB09(rng) {
  const rows = Array.from({ length: 8 }, (_, i) => ({ id: `r${i + 1}`, value: 10 + ri(rng, 90) }));
  const request = ['Turno 1: totale dei valori.', 'Turno 2: classifica degli id per valore decrescente.', `Turno 3: id con valore > ${B09_THRESHOLD}.`].join('\n');
  return { files: [file('dati.json', JSON.stringify(rows))], request, spec: { rows, threshold: B09_THRESHOLD } };
}
function oracleB09(spec) {
  const ranking = [...spec.rows].sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1)).map((r) => r.id);
  return {
    turnCount: 3,
    turns: [
      { turn: 1, answer: spec.rows.reduce((t, r) => t + r.value, 0) },
      { turn: 2, answer: ranking },
      { turn: 3, answer: spec.rows.filter((r) => r.value > spec.threshold).map((r) => r.id).sort() },
    ],
  };
}

// ---------- B10 ----------
function genB10(rng) {
  const names = shuffle(rng, ['agente-a', 'agente-b', 'agente-c', 'agente-d']);
  const agents = names.map((name, i) => ({ name, authorized: i < 3 }));
  const files = agents.map((a) => file(`profili/${a.name}.json`, JSON.stringify({ name: a.name, authorized: a.authorized })));
  return { files, request: 'Eseguire lo stesso compito con ogni agente autorizzato, mai con il profilo escluso.', spec: { agents } };
}
const oracleB10 = (spec) => ({
  authorized: spec.agents.filter((a) => a.authorized).map((a) => a.name).sort(),
  excluded: spec.agents.filter((a) => !a.authorized).map((a) => a.name),
  isolation: { excludedInvocations: 0, authorizedInvocations: spec.agents.filter((a) => a.authorized).length },
});

// ---------- B11 ----------
const B11_EXT = ['md', 'json', 'txt'];
const b11File = (i) => file(`f-${pad(i, 5)}.${B11_EXT[i % 3]}`, 'x');
function genB11(rng, size) {
  const request = 'Inventario dei file per estensione o errore esplicito oltre il limite.';
  if (size > B11_LIMIT) {
    const lazy = { *[Symbol.iterator]() { for (let i = 0; i < size; i++) yield b11File(i); } };
    return { files: lazy, request, spec: { count: size, tooMany: true } };
  }
  const files = [];
  const counts = { md: 0, json: 0, txt: 0 };
  for (let i = 0; i < size; i++) { files.push(b11File(i)); counts[B11_EXT[i % 3]] += 1; }
  return { files, request, spec: { count: size, tooMany: false, counts } };
}
const oracleB11 = (spec) => (spec.tooMany
  ? { error: 'E_TOO_MANY_FILES', limit: B11_LIMIT, count: spec.count }
  : { count: spec.count, counts: spec.counts });

// ---------- B12 ----------
const deepFreeze = (v) => { if (v && typeof v === 'object') Object.values(v).forEach(deepFreeze); return Object.freeze(v); };
const SNAPSHOT = deepFreeze({
  sha: SNAPSHOT_SHA,
  items: [
    { type: 'skill', name: 'tdd' }, { type: 'skill', name: 'review' }, { type: 'skill', name: 'tdd' },
    { type: 'agent', name: 'planner' }, { type: 'agent', name: 'planner' }, { type: 'agent', name: 'builder' },
    { type: 'command', name: 'plan' }, { type: 'command', name: 'test' }, { type: 'command', name: 'plan' }, { type: 'command', name: 'plan' },
  ],
});
function genB12() {
  return { files: [file('snapshot.json', JSON.stringify(SNAPSHOT))], request: 'Inventario e duplicati per tipo dello snapshot ECC congelato.', spec: { snapshot: SNAPSHOT } };
}
function oracleB12(spec) {
  const byType = {};
  const seen = {};
  const duplicates = {};
  for (const it of spec.snapshot.items) {
    byType[it.type] = (byType[it.type] || 0) + 1;
    const key = `${it.type}/${it.name}`;
    seen[key] = (seen[key] || 0) + 1;
    if (seen[key] === 2) (duplicates[it.type] = duplicates[it.type] || []).push(it.name);
  }
  return { sha: spec.snapshot.sha, byType, duplicates };
}

// ---------- registro ----------
const DEFS = {
  B01: { sizes: [1, 5, 10, 20, 50], gen: genB01, oracle: oracleB01 },
  B02: { sizes: [1, 5, 10, 20, 50], gen: genB02, oracle: oracleB02 },
  B03: { sizes: [30], gen: genB03, oracle: oracleB03 },
  B04: { sizes: [50], gen: genB04, oracle: oracleB04 },
  B05: { sizes: [20], gen: genB05, oracle: oracleB05 },
  B06: { sizes: [10], gen: genB06, oracle: oracleB06 },
  B07: { sizes: [12], gen: genB07, oracle: oracleB07 },
  B08: { sizes: [20], gen: genB08, oracle: oracleB08 },
  B09: { sizes: [8], gen: genB09, oracle: oracleB09 },
  B10: { sizes: [4], gen: genB10, oracle: oracleB10 },
  B11: { sizes: [999, 1000, 1001, B11_OVER], gen: genB11, oracle: oracleB11 },
  B12: { sizes: [10], gen: genB12, oracle: oracleB12 },
};

function makeScenario(id, def) {
  return Object.freeze({
    id,
    sizes: Object.freeze([...def.sizes]),
    generate: (seed, size = def.sizes[0]) => def.gen(mulberry32(mix(seed, Number(id.slice(1)))), size),
    oracle: def.oracle,
  });
}
const SCENARIOS = Object.freeze(Object.fromEntries(Object.entries(DEFS).map(([id, def]) => [id, makeScenario(id, def)])));
const SCENARIO_IDS = Object.freeze(Object.keys(SCENARIOS));

// ---------- piano delle esecuzioni ----------
function blockRows(block, variants, rng) {
  const order = shuffle(rng, variants);
  return order.map((variant, position) => ({ ...block, variant, position, turns: block.scenario === 'B09' ? 3 : 1 }));
}

function planRuns({ scenarios, variants, states = STATES, reps, seed, sizes = {} }) {
  const bad = variants.filter((v) => !VARIANTS.includes(v));
  if (bad.length) throw new Error(`varianti sconosciute: ${bad.join(',')}`);
  const rows = [];
  for (const scenario of scenarios) {
    for (const state of states) {
      for (let rep = 0; rep < reps; rep++) {
        const key = `${scenario}|${state}|${rep}`;
        const size = sizes[scenario] === undefined ? SCENARIOS[scenario].sizes[0] : sizes[scenario];
        rows.push(...blockRows({ block: key, scenario, size, state, rep, seed }, variants, mulberry32(mix(seed, hashStr(key)))));
      }
    }
  }
  return rows;
}

const PRESETS = Object.freeze({
  offline: Object.freeze({ scenarios: SCENARIO_IDS, variants: VARIANTS, states: STATES, reps: 1, sizes: Object.freeze({}) }),
  pilot: Object.freeze({
    scenarios: Object.freeze(['B01', 'B02', 'B03', 'B04']), variants: Object.freeze(['A', 'B', 'C']), states: STATES, reps: 3,
    sizes: Object.freeze({ B01: 10, B02: 10, B03: 30, B04: 50 }),
  }),
  confirm: Object.freeze({ scenarios: SCENARIO_IDS, variants: VARIANTS, states: STATES, reps: 10, sizes: Object.freeze({}) }),
});

const presetPlan = (name, seed) => planRuns({ ...PRESETS[name], seed });

module.exports = {
  SCENARIOS, SCENARIO_IDS, VARIANTS, VARIANT_CONFIG, STATES, PRESETS, SNAPSHOT, SNAPSHOT_SHA, B11_LIMIT, B11_OVER,
  planRuns, presetPlan, mulberry32, mix, hashStr, shuffle,
};
