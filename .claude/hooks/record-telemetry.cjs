const fs = require('node:fs');
const { filterBuildOutput } = require('../routing/build-output.cjs');
const { completeOperation, stopOperations } = require('../routing/delivery.cjs');
const { toolEvent, collectUsage } = require('../routing/telemetry.cjs');
const { settleUsage } = require('../routing/budget-usage.cjs');
const CLOSE = {
  PostToolUse: completeOperation, PostToolUseFailure: completeOperation, PermissionDenied: completeOperation,
  SubagentStop: stopOperations, SessionEnd: stopOperations,
};
// Un errore qui lascia l'operazione aperta: la chiude la fine del worker. Non deve togliere la telemetria.
function closeOperation(root, event) {
  try { CLOSE[event.hook_event_name]?.(root, event); } catch { /* resta in volo */ }
}
// Un errore qui lascia la quota trattenuta: nessuna prenotazione si libera senza consumo osservato.
function settleBudget(root, event) {
  try { settleUsage(root, event); } catch { /* la quota resta trattenuta */ }
}
try {
  const event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  const root = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  settleBudget(root, event);
  closeOperation(root, event);
  switch (event.hook_event_name) {
    case 'PostToolUse': {
      const filtered = process.env.CARONTE_FILTER_BUILD_OUTPUT === '0' ? null : filterBuildOutput(event);
      if (filtered) process.stdout.write(JSON.stringify({
        hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: filtered.output },
      }));
      toolEvent(root, event, 'ok', undefined, filtered?.metrics);
      break;
    }
    case 'PostToolUseFailure': toolEvent(root, event, 'failed', 'tool_failure'); break;
    case 'PermissionDenied': toolEvent(root, event, 'blocked', 'permission_denied'); break;
    case 'SessionEnd':
    case 'SubagentStop': collectUsage(root, event); break;
  }
} catch {
  // Keep the original result if the hook cannot handle it.
}
