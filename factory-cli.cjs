'use strict';
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { compile, materialize } = require('./.claude/routing/factory/compile.cjs');
const { parseStrictJson } = require('./.claude/routing/formal/config.cjs');
function main(args, root = process.cwd()) {
  try {
    if (args.length !== 2 || !['preview', 'materialize'].includes(args[0])) throw Error('Uso: caronte factory preview|materialize <intenzione.json>');
    const parsed = parseStrictJson(fs.readFileSync(args[1], 'utf8'));
    if (!parsed.ok) throw Error('JSON non valido: ' + parsed.code);
    const result = compile(root, parsed.value);
    if (args[0] === 'preview') {
      const git = args => { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 8 * 1024 * 1024 }); if (r.status !== 0) throw Error('Revisione Git non disponibile'); return r.stdout.trim(); };
      const files = [...new Set([...result.intent.files, result.intent.verify, ...result.manifest.stages.flatMap(s => s.outputs)])].sort();
      const revision = git(['rev-parse', 'HEAD']);
      const existingChanges = git(['--literal-pathspecs', 'status', '--porcelain', '--untracked-files=all', '--', ...files]);
      const diff = git(['--literal-pathspecs', 'diff', '--no-ext-diff', '--no-textconv', '--binary', 'HEAD', '--', ...files]);
      const plannedOutputs = [...new Set(result.manifest.stages.flatMap(s => s.outputs))].sort();
      console.log(JSON.stringify({ ...result, revision, existingChanges, diff, plannedOutputs }, null, 2));
    }
    else console.log(materialize(root, result));
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}
module.exports = { main };
