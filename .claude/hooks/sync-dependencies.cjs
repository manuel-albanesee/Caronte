const fs = require('node:fs');
const { initialize, readStatus } = require('../routing/telemetry.cjs');
const { sync } = require('../routing/dependencies.cjs');
const { isGateGuardDisabled, isAutonomousRtkHook } = require('./gateguard-rtk.cjs');
const { startIndexing } = require('../routing/fsr-index.cjs');
const path = require('node:path');

function coversBash(group) {
  try { return !group.matcher || new RegExp(group.matcher).test('Bash'); } catch { return false; }
}

function readBashHooks(files) {
  const hooks = [];
  try {
    for (const file of files) {
      if (!fs.existsSync(file)) continue;
      const settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      const groups = settings.hooks?.PreToolUse || [];
      if (!Array.isArray(groups)) return { error: 'indeterminato: hook PreToolUse non valido' };
      hooks.push(...groups.filter(coversBash).flatMap(group => group.hooks || []));
    }
  } catch { return { error: 'indeterminato: settings non leggibili' }; }
  return { hooks };
}

function isGateHook(hook) {
  return (hook?.args || []).some(arg => /gateguard-rtk\.cjs$/.test(arg));
}

function gateStatus(hooks, env) {
  const gate = hooks.find(isGateHook)?.args.find(arg => path.basename(arg).toLowerCase() === 'gateguard-fact-force.js');
  if (!gate) return 'non configurato';
  if (!fs.existsSync(gate)) return 'indeterminato: modulo non trovato';
  return isGateGuardDisabled(env) ? 'disattivato nell’ambiente' : 'configurato';
}

function gateGuardStatus(root, env = process.env) {
  const files = [
    path.join(root, '.claude/settings.local.json'), path.join(root, '.claude/settings.json'),
    path.join(env.CLAUDE_CONFIG_DIR || path.join(require('node:os').homedir(), '.claude'), 'settings.json'),
  ];
  const { hooks, error } = readBashHooks(files);
  if (error) return error;
  const leftover = hooks.some(isAutonomousRtkHook)
    ? '; hook RTK autonomo presente: esegui caronte update o caronte install-project per toglierlo' : '';
  return gateStatus(hooks, env) + leftover;
}

const labels = { ecc: 'ECC', fsr: 'FastSkillRetrieval', headroom: 'Headroom' };

function updateMessages(result) {
  const entries = Object.entries(result);
  const messages = entries.filter(([, status]) => status.changed)
    .map(([name, status]) => (labels[name] || name) + ' aggiornato a ' + status.version);
  const pending = entries.filter(([name, status]) => !status.changed && status.pending && ['fsr', 'headroom'].includes(name))
    .map(([name, status]) => labels[name] + ' ' + status.pending);
  if (pending.length) messages.push('Disponibili ' + pending.join(', ') + ': si installano al prossimo caronte start (oppure con caronte update a sessione chiusa)');
  return messages;
}

function telemetryMessage(enabled) {
  return enabled
    ? 'Caronte: telemetria locale attiva nei metadati Git del worktree; copre questa sessione e i suoi subagent. Registra esiti e conteggi, non prompt o codice. Disattiva con /caronte-telemetry-off'
    : 'Caronte: telemetria locale disattivata per questo worktree. Riattiva con /caronte-telemetry-on.';
}

// Messaggio di avvio: telemetria, GateGuard, aggiornamenti e primo indice, in quest'ordine.
function startupMessage({ telemetry, gateGuard, result, indexing }) {
  const messages = [telemetryMessage(telemetry), 'Caronte: GateGuard ' + gateGuard, ...updateMessages(result)];
  if (indexing.started && indexing.firstBuild) {
    messages.push('FastSkillRetrieval: primo indice di skill, agent e comandi in costruzione in background (circa 3 minuti). Poi si aggiorna da solo quando cambia qualcosa');
  }
  return messages.join('. ') + '.';
}

async function start(root) {
  initialize(root);
  const result = await sync(root).catch(error => {
    process.stderr.write('Aggiornamento dipendenze del kit: ' + error.message + '\n');
    return {};
  });
  const indexing = startIndexing(root);
  const systemMessage = startupMessage({ telemetry: readStatus(root), gateGuard: gateGuardStatus(root), result, indexing });
  process.stdout.write(JSON.stringify({ systemMessage }));
}

async function main() {
  const event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  if (['startup', 'resume'].includes(event.source)) await start(process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
}
if (require.main === module) main().catch(error => process.stderr.write('Aggiornamento dipendenze del kit: ' + error.message + '\n'));
module.exports = { gateGuardStatus, startupMessage };
