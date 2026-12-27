'use strict';
// Insieme chiuso di regole di analisi statica, con la gravità decisa da Caronte.
const crypto = require('node:crypto');
const lintTools = require('./lint-tools.cjs');

const sonar = (severity, ...ids) => ids.map(id => [`sonarjs/${id}`, { severity }]);

const RULES = Object.fromEntries([
  ...sonar('alta', 'no-extra-arguments', 'no-element-overwrite', 'no-identical-expressions', 'no-all-duplicated-branches',
    'code-eval', 'no-delete-var'),
  ...sonar('media', 'super-linear-regex', 'hashing', 'no-ignored-exceptions', 'block-scoped-var',
    'no-floating-point-equality', 'publicly-writable-directories', 'no-clear-text-protocols'),
  ...sonar('bassa', 'no-nested-conditional', 'no-nested-template-literals', 'no-nested-assignment', 'void-use',
    'single-char-in-character-classes', 'concise-regex', 'single-character-alternation', 'no-redundant-boolean'),
  ['no-unused-vars', {
    severity: 'media',
    options: { ignoreRestSiblings: true, argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
  }],
]);

const OFF = {
  'sonarjs/cognitive-complexity': 'La complessità la misura crapper.',
  'sonarjs/regex-complexity': 'La complessità la misura crapper.',
  'sonarjs/no-identical-functions': 'I duplicati li misura dryer.',
  'sonarjs/no-duplicate-string': 'I duplicati li misura dryer.',
  'sonarjs/no-inverted-boolean-check': 'Il confronto negato è voluto per i valori non numerici.',
  'sonarjs/no-os-command-from-path': 'Sono punti da rivedere, non difetti.',
  'sonarjs/file-permissions': 'Sono punti da rivedere, non difetti.',
  'sonarjs/no-unused-vars': 'La sostituisce la regola di ESLint.',
  'sonarjs/assertions-in-tests': 'Non riconosce gli aiuti che contengono assert.',
  'sonarjs/explicit-test-skip': 'Lo skip è voluto se manca lo strumento.',
  'sonarjs/no-unenclosed-multiline-block': 'Segnala istruzioni volute sulla stessa riga.',
  'sonarjs/updated-loop-counter': "Segnala i lettori che avanzano apposta l'indice.",
  'sonarjs/no-control-regex': 'Segnala i controlli voluti sui caratteri di controllo.',
};

const TEST_OFF = {
  'sonarjs/publicly-writable-directories': 'Nei test le cartelle temporanee sono volute.',
  'sonarjs/no-clear-text-protocols': 'Nei test gli indirizzi in chiaro sono dati di prova.',
  'sonarjs/no-floating-point-equality': 'Nei test il confronto esatto è voluto.',
};

const TEST_FILE = /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/;
// Data da cui valgono le regole attuali: chi cambia RULES, TEST_OFF o le versioni la aggiorna con tests/eslint-rules.test.cjs.
const RULES_SINCE = '2026-12-27T00:00:00.000Z';
const LINT_FILE = /\.(js|mjs|cjs|jsx|ts|tsx|mts|cts)$/;

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
}

function rulesSha256(rules = RULES, testOff = TEST_OFF, pinned = lintTools.PINNED) {
  const text = JSON.stringify(canonical({ rules, testOff, pinned }));
  return crypto.createHash('sha256').update(text).digest('hex');
}

module.exports = { RULES, OFF, TEST_OFF, TEST_FILE, LINT_FILE, RULES_SINCE, rulesSha256 };
