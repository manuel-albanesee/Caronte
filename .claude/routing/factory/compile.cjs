'use strict';
const fs = require('node:fs'), path = require('node:path');
const crypto = require('node:crypto');
const { validateIntent } = require('./recipes.cjs');
const { makeIntent, requireIntent } = require('./domain.cjs');
const { canonicalize, digestOf } = require('../formal/config.cjs');
const { validatePlan, indexStages } = require('../formal/plan.cjs');
const { solvePlan } = require('../formal/planner.cjs');
const icm = require('../icm.cjs');

// The bundled frozen catalog is a trusted static fixture, not a deployed host catalog.
// This preview does not accept a catalog from the request or confer authority.
function derive(ir) {
  const stages = ir.stages.map(s => ({ id: s.id, contract: s.contract, inputs: s.inputs, outputs: s.outputs,
    dependsOn: s.dependsOn, profile: s.profile, class: s.class, verify: s.verify }));
  const tasks = ir.stages.map(s => ({ taskId: s.id, stage: s.id, dependsOn: s.dependsOn,
    duration: 1, worktreeId: s.worktreeId, access: s.access, allowedProfiles: [s.profile], ...(s.reservation === undefined ? {} : { reservation: s.reservation }) }));
  return { manifest: { version: 1, runId: ir.id, objective: ir.intent.expected, formalPlan: ir.base + '/plan.json', stages },
    plan: { schemaVersion: 1, planId: ir.id, tasks } };
}
function verifyCompilation(root, result) {
  const fresh = build(root, result.intent);
  if (canonicalize(fresh) !== canonicalize(result)) throw Error('Compilazione divergente da intenzione e catalogo');
  const expected = derive(result.ir);
  if (canonicalize(expected.manifest) !== canonicalize(result.manifest) || canonicalize(expected.plan) !== canonicalize(result.plan)) throw Error('Manifest o piano divergente dalla IR');
  icm.validateManifest(root, result.manifest);
  const checked = validatePlan(result.plan, { maxTasks: 32 });
  if (!checked.ok) throw Error('Piano formale non valido: ' + checked.field);
  const indexed = indexStages(result.plan, result.manifest);
  if (!indexed.ok) throw Error('Riferimenti incoerenti: ' + indexed.field);
  const solved = solvePlan(result.plan, {}, { timeoutMs: 10000 });
  if (solved.code !== 'FV_PLAN_SAT') throw Error('Verifica formale fallita: ' + solved.code);
  return solved;
}
function build(root, raw) {
  const recipe = validateIntent(raw);
  for (const f of [...raw.files, ...(raw.outputs || []), raw.verify]) icm.filePath(root, f, raw.files.includes(f) || f === raw.verify);
  if (!raw.verify.endsWith('.test.cjs') && !raw.verify.endsWith('.test.js')) throw Error('La verifica deve essere un test Node dichiarato');
  const input = JSON.parse(canonicalize(raw));
  const snapshots = input.files.map(file => { const data = fs.readFileSync(icm.filePath(root, file, true)); return { file, sha256: crypto.createHash('sha256').update(data).digest('hex') }; });
  const catalogDigest = digestOf(recipe);
  const id = 'factory-' + digestOf({ input, snapshots, catalogDigest }).slice(0, 16), base = '.icm/' + id;
  const snapshotPaths = snapshots.map((_, i) => base + '/inputs/' + i + '.snapshot');
  const definitions = input.version === 2 ? input.stages : recipe.stages.map((name, i) => ({ id: name, dependsOn: i ? [recipe.stages[i - 1]] : [] }));
  const stages = definitions.map(definition => {
    const name = definition.id;
    const profile = input.version === 2 || ['analysis', 'review'].includes(name) ? 'ricerca-haiku' : 'implementazione-sonnet';
    const outputs = input.version !== 2 && name === 'implementation' ? input.outputs : [base + '/' + name + '/output.md'];
    return { id: name, contract: base + '/' + name + '/CONTEXT.md', inputs: snapshotPaths, outputs,
      dependsOn: definition.dependsOn, profile, class: input.version === 2 || name === 'analysis' || name === 'review' ? 'ricerca' : 'sviluppo',
      worktreeId: 'main', access: input.version === 2 || ['analysis', 'review'].includes(name) ? 'read' : 'write',
      ...(definition.reservation === undefined ? {} : { reservation: definition.reservation }),
      verify: input.version === 2 || ['analysis', 'review'].includes(name) ? { command: 'node', args: ['-e', "const fs=require('node:fs');if(!fs.readFileSync(process.argv[1]).length)process.exit(1)", outputs[0]] } : { command: 'node', args: ['--test', input.verify] } };
  });
  const ir = { id, base, catalog: { source: 'bundled-static-fixture', digest: catalogDigest }, intent: input, snapshots, stages };
  const result = { id, base, intent: input, capabilities: recipe.capabilities, snapshots, ir, ...derive(ir) };
  return result;
}
function compile(root, raw) {
  requireIntent(raw);
  const result = build(root, raw);
  verifyCompilation(root, result);
  return result;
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
module.exports = { compile, materialize, verifyCompilation };
