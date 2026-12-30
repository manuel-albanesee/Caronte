'use strict';
// Required tests must actually run: an unavailable dependency cannot make this stage pass.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const incomplete = r => Boolean(r.error || r.status !== 0 || /#\s*SKIP\b|#\s*skipped\s+0*[1-9]\d*/i.test(r.stdout || ''));
function run(files) {
  if (files.length !== 5) throw Error('Servono i cinque file di verifica previsti');
  const env = { ...process.env };
  const assets = path.resolve(__dirname, '../../../..');
  if (!env.CARONTE_BOOTSTRAP_ASSET_DIR && ['solver.zip', 'tla2tools.jar'].every(name => fs.existsSync(path.join(assets, name)))) env.CARONTE_BOOTSTRAP_ASSET_DIR = assets;
  // The runner returns before the ICM timeout of 600 seconds, leaving time to record failure.
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files.slice(0, 4)], { encoding: 'utf8', timeout: 540000, env });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  if (incomplete(r)) { console.error('Verifica incompleta o fallita: nessun test obbligatorio può essere saltato.'); return 1; }
  return 0;
}
if (require.main === module) process.exitCode = run(process.argv.slice(2));
module.exports = { incomplete };
