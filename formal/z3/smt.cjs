'use strict';
// Combinatori puri che producono testo SMT-LIB (porting di verify_smt.py). Nessuna I/O.

// Congiunzione: un solo argomento resta com'e', nessuno vale 'true'.
function AND(...args) {
  if (args.length > 1) return '(and ' + args.join(' ') + ')';
  return args.length ? args[0] : 'true';
}

// Disgiunzione: un solo argomento resta com'e', nessuno vale 'false'.
function OR(...args) {
  if (args.length > 1) return '(or ' + args.join(' ') + ')';
  return args.length ? args[0] : 'false';
}

const NOT = (arg) => `(not ${arg})`;
const EQ = (a, b) => `(= ${a} ${b})`;
const IMP = (a, b) => `(=> ${a} ${b})`;
const ITE = (cond, yes, no) => `(ite ${cond} ${yes} ${no})`;

// Dichiarazioni: una riga per costante, nell'ordine delle chiavi.
function declarations(decls) {
  return Object.entries(decls).map(([v, t]) => `(declare-const ${v} ${t})`).join('\n');
}

// Asserzioni: vincoli e poi la condizione, una per riga.
function assertions(constraints, condition) {
  return [...constraints, condition].map((x) => `(assert ${x})`).join('\n');
}

// Testo completo di una query; (get-model) solo se richiesto.
function render(query, model = false) {
  return `; ${query.id}: ${query.description}\n(set-option :produce-models true)\n`
    + '(set-logic QF_LIA)\n' + declarations(query.decls) + '\n'
    + assertions(query.constraints, query.condition) + '\n(check-sat)\n'
    + (model ? '(get-model)\n' : '');
}

module.exports = { AND, OR, NOT, EQ, IMP, ITE, declarations, assertions, render };
