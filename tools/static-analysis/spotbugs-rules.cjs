'use strict';
// Insieme chiuso di regole SpotBugs, con la gravità decisa da Caronte.
const { rulesSha256: sha256Of } = require('./eslint-rules.cjs');
const lintTools = require('./lint-tools.cjs');

const rules = (severity, ...codes) => codes.map(code => [`spotbugs/${code}`, { severity }]);

const RULES = Object.fromEntries([
  ...rules('alta', 'NP_ALWAYS_NULL', 'NP_NULL_ON_SOME_PATH', 'NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE', 'RV_RETURN_VALUE_IGNORED',
    'EC_UNRELATED_TYPES', 'ES_COMPARING_STRINGS_WITH_EQ', 'ES_COMPARING_PARAMETER_STRING_WITH_EQ', 'BC_IMPOSSIBLE_CAST',
    'IL_INFINITE_RECURSIVE_LOOP', 'HE_EQUALS_USE_HASHCODE', 'SQL_NONCONSTANT_STRING_PASSED_TO_EXECUTE', 'OS_OPEN_STREAM',
    'OBL_UNSATISFIED_OBLIGATION'),
  ...rules('media', 'IS2_INCONSISTENT_SYNC', 'DM_DEFAULT_ENCODING', 'SF_SWITCH_FALLTHROUGH', 'UC_USELESS_CONDITION',
    'DLS_DEAD_LOCAL_STORE', 'REC_CATCH_EXCEPTION', 'DMI_INVOKING_TOSTRING_ON_ARRAY'),
  ...rules('bassa', 'SE_BAD_FIELD', 'URF_UNREAD_FIELD', 'UPM_UNCALLED_PRIVATE_METHOD'),
]);

const EXPOSE = 'Troppi falsi positivi su classi di dati e record.';

const off = (reason, ...codes) => codes.map(code => [`spotbugs/${code}`, reason]);

const OFF = Object.fromEntries([
  ...off(EXPOSE, 'EI_EXPOSE_REP', 'EI_EXPOSE_REP2'),
  ...off('Segnala costruttori che lanciano eccezioni: rumore senza difetto reale.', 'CT_CONSTRUCTOR_THROW'),
]);

const LINT_FILE = /\.java$/i;

function rulesSha256(r = RULES, disabled = OFF, pinned = { spotbugs: lintTools.SPOTBUGS_VERSION }) {
  return sha256Of(r, disabled, pinned);
}

module.exports = { RULES, OFF, LINT_FILE, rulesSha256 };
