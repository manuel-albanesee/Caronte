'use strict';
// Insieme chiuso di regole Ruff, con la gravità decisa da Caronte.
const { rulesSha256: sha256Of } = require('./eslint-rules.cjs');
const lintTools = require('./lint-tools.cjs');

const rules = (severity, ...codes) => codes.map(code => [`ruff/${code}`, { severity }]);

const RULES = Object.fromEntries([
  ...rules('alta', 'F821', 'F811', 'F632', 'F701', 'F702', 'F706', 'B006', 'B023', 'S102', 'S307', 'S301', 'S506', 'S602'),
  ...rules('media', 'F401', 'F841', 'B904', 'B017', 'S110', 'S112', 'S113', 'S108', 'S310', 'S324', 'BLE001', 'PLW0603', 'RUF006'),
  ...rules('bassa', 'B007', 'B009', 'B010', 'E711', 'E712', 'E721', 'PLW2901', 'RUF015'),
  ['ruff/syntax-error', { severity: 'alta' }],
]);

const COMPLEXITY = 'La complessità la misura crapper.';
const DUPLICATES = 'I duplicati li misura dryer.';
const STYLE = 'Stile e formattazione, fuori perimetro.';
const NAMES = 'Falsi positivi sui nomi.';

const off = (reason, ...codes) => codes.map(code => [`ruff/${code}`, reason]);

const OFF = Object.fromEntries([
  ...off(COMPLEXITY, 'C901', 'PLR0911', 'PLR0912', 'PLR0913', 'PLR0915'),
  ...off('assert è il modo di pytest.', 'S101'),
  ...off(NAMES, 'S105', 'S106', 'S107'),
  ...off(DUPLICATES, 'PIE794', 'PIE796'),
  ...off(STYLE, 'W', 'I', 'D', 'UP', 'N', 'Q', 'COM', 'ANN', 'ERA', 'T20', 'E501', 'E1', 'E2', 'E3'),
]);

const TEST_OFF = Object.fromEntries([
  ...off('Nei test le cartelle temporanee sono volute.', 'S108'),
  ...off('Nei test le richieste senza timeout sono dati di prova.', 'S113'),
  ...off('Nei test gli indirizzi aperti sono dati di prova.', 'S310'),
]);

const TEST_FILE = /(^|\/)(test|tests|__tests__)\/|(^|\/)test_[^/]*\.py$|_test\.py$|(^|\/)conftest\.py$/;
// Data da cui valgono le regole attuali: chi cambia RULES, TEST_OFF o la versione la aggiorna.
const RULES_SINCE = '2026-12-27T00:00:00.000Z';
const LINT_FILE = /\.py$/;

// Codici passati a `--select`, senza prefisso e senza syntax-error.
const SELECT = Object.keys(RULES).filter(id => id !== 'ruff/syntax-error').map(id => id.slice('ruff/'.length));

function rulesSha256(r = RULES, testOff = TEST_OFF, pinned = { ruff: lintTools.RUFF_VERSION }) {
  return sha256Of(r, testOff, pinned);
}

module.exports = { RULES, OFF, TEST_OFF, TEST_FILE, LINT_FILE, RULES_SINCE, SELECT, rulesSha256 };
