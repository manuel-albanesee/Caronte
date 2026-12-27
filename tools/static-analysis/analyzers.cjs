'use strict';
// Registro degli analizzatori: uno per linguaggio, scelto dall'estensione.
const path = require('node:path');
const eslintRules = require('./eslint-rules.cjs');
const ruffRules = require('./ruff-rules.cjs');
const spotbugsRules = require('./spotbugs-rules.cjs');
const lintTools = require('./lint-tools.cjs');

const LINT_DIR = '.caronte/lint';

const ANALYZERS = [
  {
    id: 'eslint',
    matches: relPath => eslintRules.LINT_FILE.test(relPath),
    rules: eslintRules,
    baseline: `${LINT_DIR}/eslint-baseline.json`,
    exceptions: `${LINT_DIR}/eslint-exceptions.json`,
    runner: path.join(__dirname, 'eslint-runner.cjs'),
    toolId: () => `eslint@${lintTools.PINNED.eslint}`,
    check: opts => lintTools.check(opts),
    timeoutMs: 120000,
  },
  {
    id: 'ruff',
    matches: relPath => ruffRules.LINT_FILE.test(relPath),
    rules: ruffRules,
    baseline: `${LINT_DIR}/ruff-baseline.json`,
    exceptions: `${LINT_DIR}/ruff-exceptions.json`,
    runner: path.join(__dirname, 'ruff-runner.cjs'),
    toolId: () => `ruff@${lintTools.RUFF_VERSION}`,
    check: opts => lintTools.checkRuff(opts),
    timeoutMs: 120000,
  },
  {
    id: 'spotbugs',
    matches: relPath => spotbugsRules.LINT_FILE.test(relPath),
    rules: spotbugsRules,
    baseline: `${LINT_DIR}/spotbugs-baseline.json`,
    exceptions: `${LINT_DIR}/spotbugs-exceptions.json`,
    runner: path.join(__dirname, 'spotbugs-runner.cjs'),
    toolId: () => `spotbugs@${lintTools.SPOTBUGS_VERSION}`,
    check: opts => lintTools.checkSpotbugs(opts),
    needsBuild: true,
    identity: 'member',
    timeoutMs: 600000,
  },
];

function analyzerFor(relPath) {
  return ANALYZERS.find(a => a.matches(relPath)) || null;
}

function analyzerById(id) {
  return ANALYZERS.find(a => a.id === id) || null;
}

module.exports = { ANALYZERS, analyzerFor, analyzerById };
