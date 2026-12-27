'use strict';
// Query Z3 di T02: tabella di computeCriteria per un criterio con un solo test.
// Variabili: expect (0 red-green, 1 green-green, 2 green), check = check fresco e verde,
// redf = prova fresca, has = esiste il risultato del test, kind (0 assertion,
// 1 load-attributed, 2 pass, 3 load-env, 4 timeout), ran = test eseguiti alla base.
const smt = require('../z3/smt.cjs');
const { AND, OR, NOT, EQ, IMP } = smt;

const EXPECTS = ['red-green', 'green-green', 'green'];
const KINDS = ['assertion', 'load-attributed', 'pass', 'load-env', 'timeout'];
const RAN = [0, 1];

const DECLS = { expect: 'Int', check: 'Bool', redf: 'Bool', has: 'Bool', kind: 'Int', ran: 'Int' };
const DOMAIN = [
  AND('(>= expect 0)', '(<= expect 2)'), AND('(>= kind 0)', '(<= kind 4)'), AND('(>= ran 0)', '(<= ran 1)'),
];

const isKind = (...ks) => OR(...ks.map((k) => EQ('kind', KINDS.indexOf(k))));
const baseOk = (mut) => OR(
  AND(EQ('expect', 0), isKind('assertion', 'load-attributed', ...(mut === 'load_env_red' ? ['load-env'] : []))),
  AND(EQ('expect', 1), isKind('pass'), mut === 'green_no_ran' ? 'true' : '(>= ran 1)'),
);

// Modello della tabella: soddisfatto in base a check, prova fresca e base
function satisfied(mut) {
  const withRed = AND('redf', 'has', baseOk(mut));
  return AND('check', OR(EQ('expect', 2), withRed));
}

// Proprieta' scritta a mano
function required() {
  return AND(
    'check',
    IMP(NOT(EQ('expect', 2)), AND('redf', 'has')),
    IMP(EQ('expect', 0), isKind('assertion', 'load-attributed')),
    IMP(EQ('expect', 1), AND(isKind('pass'), '(>= ran 1)')),
  );
}

// Valutazione JS della stessa tabella, per il confronto con computeCriteria
function modelSatisfied({ expect, check, redf, has, kind, ran }) {
  if (!check) return false;
  if (expect === 'green') return true;
  if (!redf || !has) return false;
  if (expect === 'red-green') return kind === 'assertion' || kind === 'load-attributed';
  return kind === 'pass' && ran >= 1;
}

const spec = (id, kind, expected, description, condition) => ({
  id, kind, expected, description, decls: DECLS, constraints: DOMAIN, condition,
});

const SPECS = [
  spec('T02_crit_safe', 'safety', 'unsat', 'Soddisfatto implica check fresco, prova fresca ed esito alla base atteso',
    AND(satisfied(), NOT(required()))),
  spec('T02_crit_red_green_reachable', 'nonvacuity', 'sat', 'Esiste un criterio red-green soddisfatto', AND(satisfied(), EQ('expect', 0))),
  spec('T02_crit_green_green_reachable', 'nonvacuity', 'sat', 'Esiste un criterio green-green soddisfatto', AND(satisfied(), EQ('expect', 1))),
  spec('T02_crit_exact', 'safety', 'unsat', 'Soddisfatto coincide con la proprieta\'',
    AND(NOT(`(= ${satisfied()} ${required()})`))),
  spec('T02_crit_mut_load_env_red', 'mutation', 'sat', 'Un rosso load-env accettato come rosso valido',
    AND(satisfied('load_env_red'), NOT(required()))),
  spec('T02_crit_mut_green_no_ran', 'mutation', 'sat', 'green-green accettato senza test eseguiti',
    AND(satisfied('green_no_ran'), NOT(required()))),
];

function queries() {
  return SPECS.map((s) => ({ id: s.id, property: 'T02', kind: s.kind, expected: s.expected, text: smt.render(s, s.expected === 'sat') }));
}

module.exports = { queries, SPECS, DECLS, DOMAIN, satisfied, modelSatisfied, EXPECTS, KINDS, RAN };
