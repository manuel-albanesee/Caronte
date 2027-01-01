'use strict';
// M00 observed an external Agent/Task client, not its provider request API.
// This module does not invoke a model or confer authority to execute an intent.
const { parseIntent } = require('./intent-schema.cjs');
const CAPABILITIES = Object.freeze({
  'claude-code-agent-task': Object.freeze({ schemaConstrained: false, status: 'unverified', strategy: 'strict-local', evidence: 'M00.02.01' }),
});
function capability(route) {
  return Object.hasOwn(CAPABILITIES, route) ? CAPABILITIES[route] : Object.freeze({ schemaConstrained: false, status: 'unknown', strategy: 'strict-local' });
}
// Returns a single proposal, not an automatic model call. No raw output is echoed.
function localSession() {
  let phase = 'initial';
  return Object.freeze({ submit(text) {
    if (phase === 'done') return { status: 'diagnostic', code: 'INTENT_SESSION_CLOSED' };
    try {
      const intent = parseIntent(text); phase = 'done';
      return { status: 'accepted', intent };
    } catch {
      if (phase === 'initial') {
        phase = 'correction';
        return { status: 'correction_proposed', code: 'INTENT_INVALID', instruction: 'Return one JSON intent conforming to the current catalog schema; no extra fields.' };
      }
      phase = 'done';
      return { status: 'diagnostic', code: 'INTENT_INVALID_AFTER_CORRECTION' };
    }
  } });
}
module.exports = { capability, localSession };
