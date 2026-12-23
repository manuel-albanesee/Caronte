'use strict';
// UserPromptSubmit e PostToolUse (Agent|Task): salva la baseline del worktree; su UserPromptSubmit passa il prompt all'autopilota ICM.
// Stop: se il coordinatore ha cambiato file non esenti oltre le soglie di policy.json senza delegare (anche con sed -i, node o
// redirezioni di shell), riapre il turno una volta con il motivo; solo senza blocco chiama l'autopilota (onStop). Non esegue verify né check.
// Errori interni non bloccano mai (fail open); gli eventi dei sotto-agent sono ignorati.
const fs = require('node:fs');
const policyRules = require('../routing/policy.cjs');

function loadAutopilot() {
  try { return require('../routing/autopilot.cjs'); } catch { return null; }
}

function attempt(fn) {
  try { return fn(); } catch { return null; }
}

function onPromptEvent(root, event, env, ap) {
  attempt(() => policyRules.markBaseline(root, event, env));
  const res = ap && attempt(() => ap.onPrompt(root, event, Date.now()));
  return res && res.message ? { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: res.message } } : null;
}

function onStopEvent(policy, root, event, env, ap) {
  const reason = policyRules.stopCheck(policy, root, event, env);
  if (reason) return { decision: 'block', reason };
  return ap ? attempt(() => ap.onStop(root, event, Date.now())) : null;
}

function onPostToolUseEvent(root, event, env) {
  policyRules.markBaseline(root, event, env);
  return null;
}

function projectRoot(event, env) {
  return env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
}

function dispatch(name, policy, root, event, env, ap) {
  if (name === 'Stop') return onStopEvent(policy, root, event, env, ap);
  if (name === 'UserPromptSubmit') return onPromptEvent(root, event, env, ap);
  if (name === 'PostToolUse') return onPostToolUseEvent(root, event, env);
  return null;
}

function run(event, env = process.env, ap = loadAutopilot()) {
  if (!event || event.agent_id) return null;
  const root = projectRoot(event, env);
  try {
    const policy = policyRules.load(root, env);
    return policy ? dispatch(event.hook_event_name, policy, root, event, env, ap) : null;
  } catch { /* fail open: un errore interno non blocca la sessione */ }
  return null;
}

// stdin = fd 0 diretto: toccare process.stdin mette la pipe in modalità non bloccante (EAGAIN se il JSON arriva dopo l'avvio).
function main({ stdin = { fd: 0 }, stdout = process.stdout, env = process.env } = {}) {
  try {
    const event = JSON.parse(fs.readFileSync(stdin.fd, 'utf8').replace(/^\uFEFF/, ''));
    const out = run(event, env);
    if (out) stdout.write(JSON.stringify(out));
  } catch { /* fail open: exit sempre 0 */ }
}
if (require.main === module) main();
module.exports = { run, main };
