'use strict';
// caronte formal doctor [--json]: mostra modalità, fonti e capacità del kit formale. Non avvia strumenti.
// Uscite: 0 nessun requisito attivo assente, 1 requisito assente o kit non installato, 2 uso errato.
const fs = require('node:fs');
const path = require('node:path');

const USAGE = 'Uso: caronte formal doctor [--json]';
const MISSING_KIT = 'Kit formale non installato: .claude/routing/formal/ mancante';

const validArgs = args => args[0] === 'doctor' && args.length <= 2 && (args.length === 1 || args[1] === '--json');
const doctorFile = root => path.join(root, '.claude', 'routing', 'formal', 'doctor.cjs');
const show = (report, render, json) => (json ? JSON.stringify(report, null, 2) : render(report));

function main(args, { root = process.cwd(), env = process.env, home, out = console.log, err = console.error } = {}) {
  if (!validArgs(args)) { err(USAGE); return 2; }
  const file = doctorFile(root);
  if (!fs.existsSync(file)) { err(MISSING_KIT); return 1; }
  const { diagnose, render } = require(file);
  const report = diagnose({ root, env, home });
  out(show(report, render, args[1] === '--json'));
  return report.ok ? 0 : 1;
}
module.exports = { main };
