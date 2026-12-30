'use strict';
// Required tests must actually run: an unavailable dependency cannot make this stage pass.
const { spawnSync } = require('node:child_process');
const files = process.argv.slice(2);
if (files.length !== 4) throw Error('Servono i quattro file di verifica previsti');
const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files.slice(0, 3)], { encoding: 'utf8', timeout: 300000 });
process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
if (r.error || r.status !== 0 || /#\s*(?:SKIP|skipped\s+[1-9])/i.test(r.stdout || '')) {
  console.error('Verifica incompleta o fallita: nessun test obbligatorio può essere saltato.'); process.exitCode = 1;
}
