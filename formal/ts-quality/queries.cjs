'use strict';
// Query Z3 di T02: la scelta dei test non esclude un import che un runner puo' caricare.
// "kept" nasce dalle tabelle di rules.cjs; R (cosa carica il runner) e' scritto a mano, indipendente.
const smt = require('../z3/smt.cjs');
const { AND, OR, NOT, EQ } = smt;

// Insiemi scritti a mano per R e per l'universo delle estensioni
const CODE = ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.vue'];
const LEAF = ['.json', '.css', '.node'];
const EXT = [...CODE, ...LEAF];
const KINDS = ['REL_EXACT', 'REL_JS_TO_TS', 'REL_NOEXT', 'REL_INDEX', 'BARE_BUILTIN', 'BARE_INSTALLED', 'BARE_OTHER', 'DYNAMIC'];
const REL = [0, 1, 2, 3];
const TS_EXT = ['.ts', '.tsx', '.mts', '.cts'];
const REAL_PAIRS = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };

const kindIn = (idx) => OR(...idx.map((i) => EQ('kind', i)));
const extIn = (v, names) => OR(...names.map((n) => EQ(v, EXT.indexOf(n))));
const code = (v) => extIn(v, CODE);

// Verita' hand-written: quando il runner puo' caricare il sorgente
function runnerLoads(withDup) {
  const pairs = Object.entries(REAL_PAIRS).map(([s, ts]) => AND(extIn('spec', [s]), extIn('target', ts)));
  const parts = [
    kindIn([6, 7]),
    AND(EQ('kind', 0), EQ('target', 'spec'), code('target')),
    AND(EQ('kind', 1), OR(...pairs)),
    AND(kindIn([2, 3]), code('target')),
    AND('remap', kindIn([0, 1, 2, 3, 5]), code('target')),
  ];
  if (withDup) parts.push(AND('dup', kindIn(REL), 'cand'));
  return OR(...parts);
}

// Verifica che le estensioni delle tabelle stiano nell'universo del modello
function idx(ext) {
  if (!EXT.includes(ext)) throw new Error(`estensione fuori dal modello: ${ext}`);
  return ext;
}

// Candidato risolto dal runner, secondo le tabelle
function candidate(t, o) {
  const map = o.noJsMap ? {} : t.TS_MAP;
  const pairs = Object.entries(map).map(([s, ts]) => AND(extIn('spec', [idx(s)]), extIn('target', ts.map(idx))));
  return OR(
    AND(EQ('kind', 0), EQ('target', 'spec')),
    AND(EQ('kind', 1), OR(...pairs)),
    AND(kindIn([2, 3]), extIn('target', [...t.FOLLOWED.map(idx), '.json'])),
  );
}

// Modello di "kept": il test si tiene (non viene escluso) per quel tipo di import
function keptModel(t, o = {}) {
  const leaves = [...t.LEAVES, ...(o.noTs ? TS_EXT : []), ...(o.unknownLeaf ? ['.vue'] : [])].map(idx);
  const cand = candidate(t, o);
  return OR(
    o.ignoreRemap ? 'false' : 'remap',
    kindIn(o.bareOther ? [7] : [6, 7]),
    o.dropUnresolved ? 'false' : AND(kindIn(REL), NOT(cand)),
    AND(kindIn(REL), cand, o.firstCand ? NOT('dup') : 'true', NOT(extIn('target', leaves))),
  );
}

function decls() {
  return { kind: 'Int', spec: 'Int', target: 'Int', dup: 'Bool', remap: 'Bool' };
}

function ranges() {
  return [`(and (>= kind 0) (< kind ${KINDS.length}))`, `(and (>= spec 0) (< spec ${EXT.length}))`,
    `(and (>= target 0) (< target ${EXT.length}))`];
}

function build(t, spec) {
  const o = spec.opts || {};
  const loads = runnerLoads(Boolean(o.firstCand));
  const kept = keptModel(t, o);
  const cons = o.firstCand ? [`(= cand ${candidate(t, o)})`] : [];
  const d = o.firstCand ? { ...decls(), cand: 'Bool' } : decls();
  const cond = spec.reach ? AND(NOT(loads), NOT(kept)) : AND(loads, NOT(kept));
  return { id: spec.id, description: spec.description, decls: d, constraints: [...ranges(), ...cons], condition: cond };
}

const SPECS = [
  { id: 'T02_select_safe', kind: 'safety', expected: 'unsat', description: 'Ogni import caricabile mantiene il test' },
  { id: 'T02_select_reachable', kind: 'nonvacuity', expected: 'sat', reach: true, description: 'Esiste un import che il runner non carica' },
  { id: 'T02_select_mut_no_ts_ext', kind: 'mutation', expected: 'sat', opts: { noTs: true }, description: 'Estensioni TypeScript non seguite' },
  { id: 'T02_select_mut_no_js_map', kind: 'mutation', expected: 'sat', opts: { noJsMap: true, dropUnresolved: true }, description: 'Nessuna mappa .js verso .ts e import non risolto ignorato' },
  { id: 'T02_select_mut_bare_other', kind: 'mutation', expected: 'sat', opts: { bareOther: true }, description: 'BARE_OTHER trattato come pacchetto' },
  { id: 'T02_select_mut_first_candidate', kind: 'mutation', expected: 'sat', opts: { firstCand: true }, description: 'Solo il primo candidato se duplicato' },
  { id: 'T02_select_mut_unknown_leaf', kind: 'mutation', expected: 'sat', opts: { unknownLeaf: true }, description: 'File non seguito trattato come foglia' },
  { id: 'T02_select_mut_remap', kind: 'mutation', expected: 'sat', opts: { ignoreRemap: true }, description: 'Remap ignorato' },
];

// Le 8 query di T02, con le tabelle condivise caricate al momento
function queries() {
  const tables = require('../../.claude/routing/rules.cjs');
  return SPECS.map((s) => {
    const q = build(tables, s);
    return { id: s.id, property: 'T02', kind: s.kind, expected: s.expected, text: smt.render(q, s.expected === 'sat') };
  });
}

module.exports = { queries, keptModel, SPECS };
