const fs = require('node:fs');

function isShellEvent(event) {
  return event.hook_event_name === 'PreToolUse' && ['Bash', 'PowerShell'].includes(event.tool_name) &&
    typeof event.tool_input?.command === 'string';
}

// PreToolUse su Bash: GateGuard ECC, se attivo, decide prima dell'esecuzione. Caronte non usa più RTK:
// l'output lo comprime Headroom. Il nome del file resta perché le registrazioni già installate puntano qui;
// il loro terzo argomento (l'eseguibile rtk) è ignorato.
async function run(input, gate, env = process.env) {
  const event = JSON.parse(input);
  if (!isShellEvent(event)) {
    throw Error('Expected a Claude Code Bash or PowerShell PreToolUse event.');
  }
  // GateGuard valuta solo eventi Bash.
  if (event.tool_name !== 'Bash' || isGateGuardDisabled(env)) return {};
  const result = await gate(input);
  if (result === input) return {};
  // ECC returns the original input on pass, and a hook result on denial.
  // Keep its decision and diagnostic output intact.
  if (result && typeof result === 'object') return result;
  throw Error('Unexpected ECC GateGuard result.');
}

function isGateGuardDisabled(env = process.env) {
  const value = String(env.ECC_GATEGUARD || '').trim().toLowerCase();
  return String(env.GATEGUARD_DISABLED || '').trim() === '1' ||
    ['0', 'false', 'off', 'disabled', 'disable'].includes(value);
}

const DIRECT_RTK_HOOK = /(?:^|[\s/"'])rtk(?:\.exe)?["']?\s+hook\s+claude(?=[\s;&|)"']|$)/i;
const RTK_REWRITE = /(?:^|[\s/"'])rtk-rewrite\.sh(?:["'\s]|$)/i;
const RTK_WORD = /(?:^|[^\w.-])rtk(?:\.exe)?(?![\w.-])/i;
const VARIABLE_HOOK = /(?:^|[\s;&|(])["']?\$\{?\w+\}?["']?\s+hook\s+claude(?=[\s;&|)"']|$)/i;

function isArgsRtkHook(command, args) {
  return /(?:^|\/)rtk(?:\.exe)?$/i.test(command) && args[0] === 'hook' && args[1] === 'claude';
}

function isTextRtkHook(command) {
  return DIRECT_RTK_HOOK.test(command) || RTK_REWRITE.test(command) ||
    (RTK_WORD.test(command) && VARIABLE_HOOK.test(command));
}

function isAutonomousRtkHook(hook) {
  if (hook?.type !== 'command') return false;
  const command = (hook.command || '').replaceAll('\\', '/');
  return Array.isArray(hook.args) ? isArgsRtkHook(command, hook.args) : isTextRtkHook(command);
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const gatePath = process.argv[2];
    const input = fs.readFileSync(0, 'utf8');
    // GateGuard si carica solo quando run lo invoca; un percorso vuoto indica GateGuard non configurato.
    const result = await run(input, text => gatePath ? require(gatePath).run(text) : text);
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.exitCode ?? 0;
  }).catch(error => {
    process.stderr.write('Caronte GateGuard: ' + error.message + '\n');
    process.exitCode = 2;
  });
}

module.exports = { run, isGateGuardDisabled, isAutonomousRtkHook };
