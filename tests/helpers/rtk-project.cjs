'use strict';
// Helper condivisi dai test delle regole RTK e dell'aggiornamento (rtk-allow, rtk-aggiornamento).
// Da richiedere dopo aver impostato CLAUDE_CONFIG_DIR nel test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { OBSOLETE_ALLOW } = require('../../rtk-permissions.cjs');
const { tempDir } = require('./formal-lab.cjs');

const local = '.claude/settings.local.json';
const OBSOLETE_ASK_RTK = [
  'Bash(node *delivery.cjs apply:*)', 'PowerShell(node *delivery.cjs apply:*)',
  'Bash(node *caronte.cjs isolate enable:*)', 'Bash(node *caronte.cjs isolate disable:*)',
  'PowerShell(node *caronte.cjs isolate enable:*)', 'PowerShell(node *caronte.cjs isolate disable:*)',
  'Bash(rtk node *delivery.cjs apply:*)', 'Bash(rtk proxy node *delivery.cjs apply:*)',
];
const all = [...OBSOLETE_ALLOW, ...OBSOLETE_ASK_RTK];

const settingsOf = root => JSON.parse(fs.readFileSync(path.join(root, local), 'utf8'));
const textOf = root => fs.readFileSync(path.join(root, local), 'utf8');
function present(list, rules) { return rules.every(rule => list.includes(rule)); }
function absent(list, rules) { return rules.every(rule => !list.includes(rule)); }
function withUser(root, allow, ask) {
  const file = path.join(root, local);
  const settings = fs.existsSync(file) ? settingsOf(root) : {};
  settings.permissions = { allow: [...allow, ...(settings.permissions?.allow ?? [])], ask: [...ask, ...(settings.permissions?.ask ?? [])] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings));
}

const GATE_PATH = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const oldGate = () => ({ matcher: '^(Bash|PowerShell)$', hooks: [{ type: 'command', command: 'node', args: [GATE_PATH, '/g/gateguard-fact-force.js', '/bin/rtk'], timeout: 20, onFailure: 'block' }] });
const gateGroups = root => settingsOf(root).hooks.PreToolUse.filter(group => group.hooks.some(h => h.args?.[0] === GATE_PATH));
// Progetto con la registrazione vecchia, env RTK di Caronte e regole obsolete.
function oldProject(t, existing) {
  const root = existing ?? tempDir(t);
  const file = path.join(root, local);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const env = { CARONTE_RTK_EXECUTABLE: '/bin/rtk', RTK_DB_PATH: path.join(root, '.caronte', '.rtk', 'history.db') };
  fs.writeFileSync(file, JSON.stringify({ env, hooks: { PreToolUse: [oldGate()] }, permissions: { allow: ['Read', ...OBSOLETE_ALLOW], ask: ['Write', ...OBSOLETE_ASK_RTK] } }));
  return root;
}
function expectMigrated(root) {
  const settings = settingsOf(root);
  const groups = gateGroups(root);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].matcher, '^Bash$');
  assert.deepEqual(groups[0].hooks, [{ type: 'command', command: 'node', args: [GATE_PATH, '/g/gateguard-fact-force.js'], timeout: 20, onFailure: 'block' }]);
  assert.equal(settings.env?.CARONTE_RTK_EXECUTABLE, undefined);
  assert.equal(settings.env?.RTK_DB_PATH, undefined);
  assert.equal(settings.permissions.allow[0], 'Read');
  assert.equal(settings.permissions.ask[0], 'Write');
  assert.ok(absent(settings.permissions.allow, all) && absent(settings.permissions.ask, all));
}

module.exports = { local, OBSOLETE_ASK_RTK, all, settingsOf, textOf, present, absent, withUser, GATE_PATH, oldGate, gateGroups, oldProject, expectMigrated };
