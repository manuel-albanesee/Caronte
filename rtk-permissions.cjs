// Regole di permesso di Caronte: plan/review/handoff senza conferma, apply e simili chiedono.
const DELIVERY = 'node .claude/routing/delivery.cjs';
const rtkPrefixes = ['rtk ', 'rtk proxy '];
const deliveryRules = (prefixes, names) =>
  prefixes.flatMap(prefix => names.map(name => `Bash(${prefix}${DELIVERY} ${name}:*)`));

const CARONTE_ALLOW = Object.freeze(deliveryRules([''], ['plan', 'review', 'handoff']));
// Le regole ask con rtk restano: proteggono il comando anche se l'utente usa ancora il suo binario.
const CARONTE_ASK = Object.freeze([
  'Bash(rtk git *--ou*)',
  'Bash(git *--ou*)',
  'Bash(rtk node .claude/routing/delivery.cjs apply:*)',
  'Bash(rtk node *delivery.cjs apply*)',
  'Bash(rtk proxy node .claude/routing/delivery.cjs apply:*)',
  'Bash(rtk proxy node *delivery.cjs apply*)',
]);

// Allow che Caronte scriveva quando gestiva RTK.
const OBSOLETE_ALLOW = Object.freeze([
  ...['status', 'log', 'show', 'ls-files', 'diff'].map(name => `Bash(rtk git ${name}:*)`),
  ...deliveryRules(rtkPrefixes, ['plan', 'review', 'handoff']),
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

function ruleList(settings, key) {
  settings.permissions ??= {};
  const list = settings.permissions[key];
  if (list !== undefined && !Array.isArray(list)) throw Error('permissions.' + key + ' non valido.');
  return list ?? [];
}

function syncList(settings, key, obsolete, wanted) {
  const list = ruleList(settings, key).filter(rule => !obsolete.includes(rule));
  settings.permissions[key] = [...list, ...wanted.filter(rule => !list.includes(rule))];
}

// Toglie le regole obsolete e aggiunge quelle attuali senza toccare le regole dell'utente.
function syncPermissions(settings) {
  syncList(settings, 'allow', OBSOLETE_ALLOW, CARONTE_ALLOW);
  syncList(settings, 'ask', OBSOLETE_ASK, CARONTE_ASK);
  return settings;
}

module.exports = { CARONTE_ALLOW, CARONTE_ASK, OBSOLETE_ALLOW, OBSOLETE_ASK, syncPermissions };
