'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto');
const { validateIntent } = require('./recipes.cjs');
const { makeIntent, requireIntent } = require('./domain.cjs');
const { canonicalize, digestOf } = require('../formal/config.cjs');
const { validatePlan } = require('../formal/plan.cjs');
const icm = require('../icm.cjs');
function compile(root, raw) {
  requireIntent(raw);
  const recipe = validateIntent(raw);
  for (const f of [...raw.files, ...(raw.outputs || []), raw.verify]) icm.filePath(root, f, raw.files.includes(f) || f === raw.verify);
  if (!raw.verify.endsWith('.test.cjs') && !raw.verify.endsWith('.test.js')) throw Error('La verifica deve essere un test Node dichiarato');
  const input = JSON.parse(canonicalize(raw));
  const snapshots = input.files.map(file => { const data = fs.readFileSync(icm.filePath(root, file, true)); return { file, sha256: crypto.createHash('sha256').update(data).digest('hex') }; });
  const id = 'factory-' + digestOf({ input, snapshots }).slice(0, 16), base = '.icm/' + id;
  const snapshotPaths = snapshots.map((_, i) => base + '/inputs/' + i + '.snapshot');
  const stages = recipe.stages.map((name, i) => {
    const profile = ['analysis', 'review'].includes(name) ? 'ricerca-haiku' : 'implementazione-sonnet';
    const outputs = name === 'implementation' ? input.outputs : [base + '/' + name + '/output.md'];
    return { id: name, contract: base + '/' + name + '/CONTEXT.md', inputs: snapshotPaths, outputs, dependsOn: i ? [recipe.stages[i - 1]] : [], profile, class: name === 'analysis' || name === 'review' ? 'ricerca' : 'sviluppo', verify: ['analysis', 'review'].includes(name) ? { command: 'node', args: ['-e', "const fs=require('node:fs');if(!fs.readFileSync(process.argv[1]).length)process.exit(1)", outputs[0]] } : { command: 'node', args: ['--test', input.verify] } };
  });
  const tasks = stages.map(s => ({ taskId: s.id, stage: s.id, dependsOn: s.dependsOn, duration: 1, worktreeId: 'main', access: ['analysis', 'review'].includes(s.id) ? 'read' : 'write', allowedProfiles: [s.profile] }));
  const plan = { schemaVersion: 1, planId: id, tasks };
  const checked = validatePlan(plan, { maxTasks: 32 });
  if (!checked.ok) throw Error('Piano formale non valido: ' + checked.field);
  const manifest = { version: 1, runId: id, objective: input.expected, formalPlan: base + '/plan.json', stages };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-check-'));
  try { fs.writeFileSync(path.join(tmp, 'run.json'), JSON.stringify(manifest)); icm.loadRun(tmp, 'run.json'); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return { id, base, intent: input, capabilities: recipe.capabilities, snapshots, manifest, plan };
}
function materialize(root, result) {
  const fresh = compile(root, makeIntent(result.intent));
  if (canonicalize(fresh) !== canonicalize(result)) throw Error('Anteprima non valida o input modificato');
  fs.mkdirSync(icm.filePath(root, '.icm'), { recursive: true });
  const dir = icm.filePath(root, result.base); fs.mkdirSync(dir); // riserva esclusiva
  try {
    fs.mkdirSync(path.join(dir, 'inputs'));
    for (const [i, snapshot] of result.snapshots.entries()) { const data = fs.readFileSync(icm.filePath(root, snapshot.file, true)); if (crypto.createHash('sha256').update(data).digest('hex') !== snapshot.sha256) throw Error('Input modificato: ' + snapshot.file); fs.writeFileSync(path.join(dir, 'inputs', i + '.snapshot'), data, { flag: 'wx', mode: 0o444 }); }
    for (const stage of result.manifest.stages) { const d = path.join(dir, stage.id); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'CONTEXT.md'), result.manifest.objective + '\n', { flag: 'wx' }); }
    fs.writeFileSync(path.join(dir, 'plan.json'), canonicalize(result.plan) + '\n', { flag: 'wx' });
    fs.writeFileSync(path.join(dir, 'run.json'), canonicalize(result.manifest) + '\n', { flag: 'wx' });
    icm.loadRun(root, result.base + '/run.json');
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  return result.base + '/run.json';
}
module.exports = { compile, materialize };
