'use strict';
// caronte formal doctor [--json]: mostra modalità, fonti e capacità del kit formale. Non avvia strumenti.
// caronte formal budget [--json]: mostra limite, consumo, impegni e scostamento delle sessioni recenti.
// Uscite: 0 nessun requisito attivo assente, 1 requisito assente o kit non installato, 2 uso errato.
const fs = require('node:fs');
const path = require('node:path');

const USAGE = 'Uso: caronte formal doctor|budget [--json]';
const MISSING_KIT = 'Kit formale non installato: .claude/routing/formal/ mancante';

const COMMANDS = {
  doctor: { file: 'doctor.cjs', run: ({ diagnose }, { root, env, home }) => { const report = diagnose({ root, env, home }); return { report, ok: report.ok }; } },
  budget: { file: 'budget.cjs', run: ({ readAll }, { root }) => { const report = readAll(root); return { report, ok: report.every(row => !row.error) }; } },
};
const validArgs = args => Object.hasOwn(COMMANDS, args[0] ?? '') && args.length <= 2 && (args.length === 1 || args[1] === '--json');
const moduleFile = (root, name) => path.join(root, '.claude', 'routing', 'formal', name);
const show = (report, render, json) => (json ? JSON.stringify(report, null, 2) : render(report));

function main(args, { root = process.cwd(), env = process.env, home, out = console.log, err = console.error } = {}) {
  if (!validArgs(args)) { err(USAGE); return 2; }
  const command = COMMANDS[args[0]], file = moduleFile(root, command.file);
  if (!fs.existsSync(file)) { err(MISSING_KIT); return 1; }
  const kit = require(file);
  const { report, ok } = command.run(kit, { root, env, home });
  out(show(report, kit.render, args[1] === '--json'));
  return ok ? 0 : 1;
}
module.exports = { main };
