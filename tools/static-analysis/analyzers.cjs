'use strict';
// Registro degli analizzatori: qui entreranno gli altri linguaggi.
const { LINT_FILE } = require('./eslint-rules.cjs');

const ANALYZERS = [{ id: 'eslint', matches: relPath => LINT_FILE.test(relPath) }];

function analyzerFor(relPath) {
  return ANALYZERS.find(a => a.matches(relPath)) || null;
}

module.exports = { ANALYZERS, analyzerFor };
