'use strict';
// PreToolUse (Read|Grep|Edit|Write|MultiEdit|NotebookEdit|Skill) e PostToolUse (Agent|Task) del solo thread principale:
// conta letture e modifiche dirette del coordinatore nel turno e, oltre le soglie di policy.json, nega con l'indicazione del profilo a cui delegare.
// Con policy.json illeggibile il coordinatore non legge e non scrive file fuori da .claude/routing. Gli altri errori interni non bloccano; il controllo non si disattiva (CARONTE_DELEGATION accetta balanced o strict).
const fs = require('node:fs');
const path = require('node:path');
const policyRules = require('../routing/policy.cjs');
const { toolEvent } = require('../routing/telemetry.cjs');

const FILE_TOOLS = new Set(['Read', 'Grep', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const BROKEN = 'policy.json illeggibile: il coordinatore non legge e non scrive fuori da .claude/routing finché non la ripari.';
const deny = reason => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
// La riparazione resta possibile: i file di controllo del routing si leggono e si scrivono.
function outsideRouting(root, event) {
  const { file_path: file, notebook_path: notebook, path: dir } = event.tool_input || {};
  const target = path.relative(path.join(root, '.claude', 'routing'), path.resolve(event.cwd || root, file || notebook || dir || '.'));
  return target.split(path.sep)[0] === '..' || path.isAbsolute(target);
}
function brokenPolicy(root, event) {
  if (event.hook_event_name === 'PostToolUse' || !FILE_TOOLS.has(event.tool_name)) return null;
  return outsideRouting(root, event) ? deny(BROKEN) : null;
}
// Applica le soglie del turno; solo un rifiuto con un motivo di policy blocca lo strumento.
function applyPolicy(policy, root, event) {
  try {
    if (event.hook_event_name === 'PostToolUse') policyRules.coordinatorPost(policy, root, event);
    else policyRules.coordinatorPre(policy, root, event);
    return null;
  } catch (error) {
    if (!error.reason) return null;
    try { toolEvent(root, event, 'blocked', error.reason); } catch { /* telemetria facoltativa */ }
    return deny(error.message);
  }
}

function run(event, env = process.env) {
  if (!event || event.agent_id) return null;
  const root = env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  let policy;
  try { policy = policyRules.load(root, env); } catch { return brokenPolicy(root, event); }
  return policy ? applyPolicy(policy, root, event) : null;
}

function main() {
  let event;
  try { event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^﻿/, '')); } catch { return; }
  const out = run(event);
  if (out) process.stdout.write(JSON.stringify(out));
}
if (require.main === module) main();
module.exports = { run };
