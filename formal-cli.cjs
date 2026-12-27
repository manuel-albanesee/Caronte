'use strict';
// caronte formal doctor [--json]: mostra modalità, fonti e capacità del kit formale. Non avvia strumenti.
// caronte formal budget [--json]: mostra limite, consumo, impegni e scostamento delle sessioni recenti.
// caronte formal plan <plan.dag.json|run.json> [--json]: chiede a Z3 se il piano è eseguibile e mostra l'ordine o il conflitto.
// Uscite: 0 nessun requisito attivo assente e piano dimostrato, 1 requisito assente, piano bloccato o kit non installato, 2 uso errato.
const fs = require('node:fs');
const path = require('node:path');

const USAGE = 'Uso: caronte formal doctor|budget [--json], oppure caronte formal plan <plan.dag.json|run.json> [--json]';
const MISSING_KIT = 'Kit formale non installato: .claude/routing/formal/ mancante';

const COMMANDS = {
  doctor: { file: 'doctor.cjs', run: ({ diagnose }, { root, env, home }) => { const report = diagnose({ root, env, home }); return { report, ok: report.ok }; } },
  budget: { file: 'budget.cjs', run: ({ readAll }, { root }) => { const report = readAll(root); return { report, ok: report.every(row => !row.error) }; } },
  plan: { file: 'planner.cjs', operand: true, run: ({ inspect, SAT }, { root, operand }) => { const report = inspect(root, operand); return { report, ok: report.code === SAT }; } },
};
// Legge comando, file (solo per i comandi che lo chiedono) e --json; null se l'uso è errato.
function parseArgs([name, ...rest]) {
  if (!Object.hasOwn(COMMANDS, name ?? '')) return null;
  const command = COMMANDS[name], json = rest.at(-1) === '--json', operands = json ? rest.slice(0, -1) : rest;
  const right = operands.length === (command.operand ? 1 : 0) && operands.every(item => !item.startsWith('--'));
  return right ? { command, json, operand: operands[0] } : null;
}
const moduleFile = (root, name) => path.join(root, '.claude', 'routing', 'formal', name);
const show = (report, render, json) => (json ? JSON.stringify(report, null, 2) : render(report));

function main(args, { root = process.cwd(), env = process.env, home, out = console.log, err = console.error } = {}) {
  const parsed = parseArgs(args);
  if (!parsed) { err(USAGE); return 2; }
  const { command, json, operand } = parsed, file = moduleFile(root, command.file);
  if (!fs.existsSync(file)) { err(MISSING_KIT); return 1; }
  const kit = require(file);
  const { report, ok } = command.run(kit, { root, env, home, operand });
  out(show(report, kit.render, json));
  return ok ? 0 : 1;
}
module.exports = { main };
