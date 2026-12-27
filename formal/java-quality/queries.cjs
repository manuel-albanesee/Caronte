'use strict';
// Query Z3 di T02: la baseline SpotBugs e un multinsieme con chiave path|ruleId|classe|metodo.
// Un problema e nuovo se le occorrenze attuali superano quelle in elenco; la riga non fa parte
// della chiave. Un gruppo = le occorrenze con la stessa chiave (stesso metodo).
const smt = require('../z3/smt.cjs');
const { AND, NOT, EQ } = smt;

const DECLS = { cur_n: 'Int', old_n: 'Int', cur_line: 'Int', old_line: 'Int' };
const BASE = ['(>= cur_n 0)', '(>= old_n 0)'];

// Multinsieme: nuovo se le occorrenze attuali superano quelle in elenco
const multiset = () => '(> cur_n old_n)';
// Mutante insieme: conta solo la presenza della chiave
const asSet = () => AND('(> cur_n 0)', EQ('old_n', 0));
// Mutante con la riga nella chiave: la riga spostata non trova la voce in elenco
const withLine = () => AND('(> cur_n 0)', `(> cur_n (ite ${EQ('cur_line', 'old_line')} old_n 0))`);

const moved = () => [...BASE, EQ('cur_n', 'old_n'), NOT(EQ('cur_line', 'old_line'))];
const second = () => [...BASE, EQ('old_n', 1), EQ('cur_n', 2)];

function spec(id, kind, expected, description, constraints, condition) {
  return { id, kind, expected, description, decls: DECLS, constraints, condition };
}

const SPECS = [
  spec('T02_baseline_moved_lines', 'safety', 'unsat',
    'Spostare la riga di un problema nello stesso metodo non crea problemi nuovi', moved(), multiset()),
  spec('T02_baseline_second_occurrence', 'safety', 'unsat',
    'Una seconda occorrenza nello stesso metodo e un problema nuovo', second(), NOT(multiset())),
  spec('T02_baseline_reachable', 'nonvacuity', 'sat',
    'Esiste un metodo con un problema nuovo rispetto all elenco', BASE, multiset()),
  spec('T02_baseline_mut_set', 'mutation', 'sat',
    'Con un insieme la seconda occorrenza nello stesso metodo non e nuova', second(), NOT(asSet())),
  spec('T02_baseline_mut_line_key', 'mutation', 'sat',
    'Con la riga nella chiave un problema spostato risulta nuovo', moved(), withLine()),
];

// Le 5 query di T02
function queries() {
  return SPECS.map((s) => ({ id: s.id, property: 'T02', kind: s.kind, expected: s.expected, text: smt.render(s, s.expected === 'sat') }));
}

module.exports = { queries, SPECS };
