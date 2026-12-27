'use strict';
// Query Z3 di T02: verdetto del lint (due analizzatori, solo i problemi nuovi bloccano)
// e ricevuta pytest (exit 0, lcov non vuoto, versioni presenti).
const smt = require('../z3/smt.cjs');
const { AND, OR, NOT, EQ } = smt;

const AN = ['ruff', 'eslint'];
const PROBLEMS = [1, 2];
const NULL_EXIT = -1;

const bools = (names) => Object.fromEntries(names.map((n) => [n, 'Bool']));
const num = (b) => `(ite ${b} 1 0)`;
const add = (xs) => `(+ ${xs.join(' ')})`;
const names = (a) => [`${a}_missing`, ...PROBLEMS.flatMap((i) => [`${a}_old${i}`, `${a}_exc${i}`])];

// Verita' scritta a mano: blocca lo strumento mancante o un problema nuovo senza eccezione
function truth(a) {
  const blocking = PROBLEMS.map((i) => AND(NOT(`${a}_old${i}`), NOT(`${a}_exc${i}`)));
  return OR(`${a}_missing`, ...blocking);
}

// Modello a conteggi: nuovi contro nuovi coperti da eccezione
function impl(a, mut) {
  const fresh = add(PROBLEMS.map((i) => num(NOT(`${a}_old${i}`))));
  const excepted = add(PROBLEMS.map((i) => num(AND(NOT(`${a}_old${i}`), `${a}_exc${i}`))));
  const missing = mut === 'missing_tool' ? 'false' : `${a}_missing`;
  const problems = mut === 'exception_wide' ? AND(`(> ${fresh} 0)`, `(= ${excepted} 0)`) : `(> ${fresh} ${excepted})`;
  return OR(missing, problems);
}

const lintImpl = (mut) => OR(...AN.map((a) => impl(a, mut)));
const lintTruth = () => OR(...AN.map(truth));
const lintDecls = () => bools(AN.flatMap(names));

function lint(id, kind, expected, description, condition) {
  return { id, kind, expected, description, decls: lintDecls(), constraints: [], condition };
}

const exitOk = (mut) => (mut === 'exit5' ? OR(EQ('exit', 0), EQ('exit', 5)) : EQ('exit', 0));
const receiptImpl = (mut) => AND(exitOk(mut), '(> lcov_len 0)', 'python_version', 'pytest_version');
const receiptTruth = () => NOT(OR(...[1, 2, 5, NULL_EXIT].map((e) => EQ('exit', e)), '(= lcov_len 0)',
  NOT('python_version'), NOT('pytest_version')));

function receipt(id, kind, expected, description, condition) {
  const domain = OR(...[NULL_EXIT, 0, 1, 2, 5].map((e) => EQ('exit', e)));
  return {
    id, kind, expected, description,
    decls: { exit: 'Int', lcov_len: 'Int', python_version: 'Bool', pytest_version: 'Bool' },
    constraints: [domain, '(>= lcov_len 0)'],
    condition,
  };
}

const differs = (a, b) => NOT(`(= ${a} ${b})`);

const SPECS = [
  lint('T02_lint_safe', 'safety', 'unsat', 'Il verdetto blocca esattamente strumento mancante o problema nuovo senza eccezione',
    differs(lintImpl(), lintTruth())),
  lint('T02_lint_reachable', 'nonvacuity', 'sat', 'Esiste un lint che passa con problemi nuovi tutti con eccezione',
    AND(NOT(lintImpl()), `(> ${add(PROBLEMS.map((i) => num(AND('ruff_exc' + i, NOT('ruff_old' + i)))))} 0)`)),
  lint('T02_lint_mut_exception_wide', 'mutation', 'sat', 'Un\'eccezione copre anche altri problemi nuovi',
    differs(lintImpl('exception_wide'), lintTruth())),
  lint('T02_lint_mut_missing_tool', 'mutation', 'sat', 'Strumento mancante trattato come nessun problema',
    differs(lintImpl('missing_tool'), lintTruth())),
  receipt('T02_receipt_safe', 'safety', 'unsat', 'La ricevuta e\' accettata solo con exit 0, lcov non vuoto e versioni',
    differs(receiptImpl(), receiptTruth())),
  receipt('T02_receipt_reachable', 'nonvacuity', 'sat', 'Esiste una ricevuta accettata', receiptImpl()),
  receipt('T02_receipt_mut_exit5', 'mutation', 'sat', 'Exit 5 (nessun test raccolto) accettato',
    differs(receiptImpl('exit5'), receiptTruth())),
];

// Le 7 query di T02
function queries() {
  return SPECS.map((s) => ({ id: s.id, property: 'T02', kind: s.kind, expected: s.expected, text: smt.render(s, s.expected === 'sat') }));
}

module.exports = { queries, SPECS };
