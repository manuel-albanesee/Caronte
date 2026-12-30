'use strict';
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { compile, materialize } = require('./.claude/routing/factory/compile.cjs');
const { parseIntent } = require('./.claude/routing/factory/intent-schema.cjs');
function main(args, root = process.cwd()) {
  try {
    if (args.length !== 2 || !['preview', 'materialize'].includes(args[0])) throw Error('Uso: caronte factory preview|materialize <intenzione.json>');
    const intent = parseIntent(fs.readFileSync(args[1], 'utf8'));
    const result = compile(root, intent);
    if (args[0] === 'preview') {
      const git = args => { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' }); if (r.status !== 0) throw Error('Revisione Git non disponibile'); return r.stdout.trim(); };
      const files = [...new Set(result.manifest.stages.flatMap(s => s.outputs))];
      const revision = git(['rev-parse', 'HEAD']);
      const existingChanges = git(['--literal-pathspecs', 'status', '--porcelain', '--', ...files]);
      console.log(JSON.stringify({ ...result, revision, existingChanges, plannedOutputs: files }, null, 2));
    }
    else console.log(materialize(root, result));
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}
module.exports = { main };
