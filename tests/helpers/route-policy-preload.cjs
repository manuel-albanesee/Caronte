'use strict';
// Hook subprocess fixture only: simulates host authorization for these policy
// inputs. It does not execute a tool or change effect classification.
const effects = require('../../.claude/routing/formal/effects.cjs');
const names = new Set((process.env.CARONTE_TEST_POLICY_EFFECTS || '').split(','));
for (const key of ['ensureEffect', 'checkEffect']) {
  const real = effects[key];
  effects[key] = (root, name) => names.has(name) ? undefined : real(root, name);
}
