'use strict';
// UserPromptSubmit e PostToolUse (Agent|Task): salva la baseline del worktree. Stop: se il coordinatore ha cambiato file non esenti
// oltre le soglie di policy.json senza delegare (anche con sed -i, node o redirezioni di shell), riapre il turno una volta con il motivo.
// Errori interni non bloccano mai (fail open); gli eventi dei sotto-agent sono ignorati.
const fs = require('node:fs');
const policyRules = require('../routing/policy.cjs');

function run(event, env = process.env) {
  if (!event || event.agent_id) return null;
  const root = env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  try {
    const policy = policyRules.load(root, env);
    if (!policy) return null;
    if (event.hook_event_name === 'Stop') {
      const reason = policyRules.stopCheck(policy, root, event, env);
      return reason ? { decision: 'block', reason } : null;
    }
    if (['UserPromptSubmit', 'PostToolUse'].includes(event.hook_event_name)) policyRules.markBaseline(root, event, env);
  } catch { /* fail open: un errore interno non blocca la sessione */ }
  return null;
}

function main() {
  let event;
  try { event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^﻿/, '')); } catch { return; }
  const out = run(event);
  if (out) process.stdout.write(JSON.stringify(out));
}
if (require.main === module) main();
module.exports = { run };
