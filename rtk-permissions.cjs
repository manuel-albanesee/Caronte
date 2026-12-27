// Regole di permesso per i comandi rtk: letture e plan/review/handoff senza conferma, il resto chiede.
const GATEGUARD_HOOK = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const DELIVERY = 'node .claude/routing/delivery.cjs';
const prefixes = ['', 'rtk ', 'rtk proxy '];

const RTK_ALLOW = Object.freeze([
  ...['status', 'log', 'show', 'ls-files', 'diff'].map(name => `Bash(rtk git ${name}:*)`),
  ...prefixes.flatMap(prefix => ['plan', 'review', 'handoff'].map(name => `Bash(${prefix}${DELIVERY} ${name}:*)`)),
]);
const RTK_ASK = Object.freeze([
  'Bash(rtk git *--ou*)',
  'Bash(git *--ou*)',
  'Bash(rtk node .claude/routing/delivery.cjs apply:*)',
  'Bash(rtk node *delivery.cjs apply*)',
  'Bash(rtk proxy node .claude/routing/delivery.cjs apply:*)',
  'Bash(rtk proxy node *delivery.cjs apply*)',
]);

// Regole ask con `*` interno e suffisso `:*`: per Claude Code il `*` è letterale, non chiedevano mai conferma.
const OBSOLETE_ASK = Object.freeze([
  'Bash(node *delivery.cjs apply:*)',
  'PowerShell(node *delivery.cjs apply:*)',
  'Bash(node *caronte.cjs isolate enable:*)',
  'Bash(node *caronte.cjs isolate disable:*)',
  'PowerShell(node *caronte.cjs isolate enable:*)',
  'PowerShell(node *caronte.cjs isolate disable:*)',
  'Bash(rtk node *delivery.cjs apply:*)',
  'Bash(rtk proxy node *delivery.cjs apply:*)',
]);

function ruleList(settings, key, create) {
  if (create) settings.permissions ??= {};
  const list = settings.permissions?.[key];
  if (list !== undefined && !Array.isArray(list)) throw Error('permissions.' + key + ' non valido.');
  return list ?? (create ? [] : null);
}

function applyRtkPermissions(settings) {
  for (const [key, rules] of [['allow', RTK_ALLOW], ['ask', RTK_ASK]]) {
    const list = ruleList(settings, key, true);
    settings.permissions[key] = [...list, ...rules.filter(rule => !list.includes(rule))];
  }
  return settings;
}

function removeRtkPermissions(settings) {
  for (const [key, rules] of [['allow', RTK_ALLOW], ['ask', RTK_ASK]]) {
    const list = ruleList(settings, key, false);
    if (list) settings.permissions[key] = list.filter(rule => !rules.includes(rule));
  }
  return settings;
}

function removeObsoleteAsk(settings) {
  const list = ruleList(settings, 'ask', false);
  if (list) settings.permissions.ask = list.filter(rule => !OBSOLETE_ASK.includes(rule));
  return settings;
}

// L'hook coordinatore è valido se l'eseguibile rtk coincide con quello salvato nell'env.
function isRtkHook(hook, executable) {
  const args = hook?.args;
  return args?.[0] === GATEGUARD_HOOK && typeof args[2] === 'string' && args[2] !== '' && args[2] === executable;
}

function rtkConfigured(settings) {
  const groups = settings?.hooks?.PreToolUse;
  const executable = settings?.env?.CARONTE_RTK_EXECUTABLE;
  return Array.isArray(groups) && groups.some(group => (group?.hooks ?? []).some(hook => isRtkHook(hook, executable)));
}

module.exports = { RTK_ALLOW, RTK_ASK, OBSOLETE_ASK, applyRtkPermissions, removeRtkPermissions, removeObsoleteAsk, rtkConfigured };
