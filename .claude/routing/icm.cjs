const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { digestOf, loadPolicy } = require('./formal/config.cjs');
const STAMP_VERSION = 2;
const POLICY_REL = '.claude/routing/policy.json';
const RULE_KEY = /^[\w-]+(\.[\w-]+)*$/;
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const readJSON = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
function inside(root, target) {
  const rel = path.relative(root, target);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
function filePath(root, name, required = false) {
  if (typeof name !== 'string' || !name || path.isAbsolute(name)) throw Error('Usa percorsi relativi al progetto.');
  const base = fs.realpathSync(root), p = path.resolve(base, name);
  if (!inside(base, p)) throw Error('Percorso esterno al progetto: ' + name);
  let existing = p;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  if (!inside(base, fs.realpathSync(existing))) throw Error('Symlink esterno al progetto: ' + name);
  if (required && (!fs.existsSync(p) || !fs.statSync(p).isFile())) throw Error('File necessario assente: ' + name);
  return p;
}
// Lista esplicita di nomi FSR; l'assenza nei manifest storici equivale a nessuna capacità attestata.
const validCapabilities = caps => Array.isArray(caps) && new Set(caps).size === caps.length && caps.every(name => typeof name === 'string' && /^[\w:.-]{1,128}$/.test(name));
const validRules = rules => Array.isArray(rules) && rules.length > 0 && new Set(rules).size === rules.length &&
  rules.every(key => typeof key === 'string' && RULE_KEY.test(key));
const text = (value, pattern) => typeof value === 'string' && pattern.test(value);
const validTimeout = value => value === undefined || (Number.isInteger(value) && value >= 1 && value <= 600000);
const validVerify = verify => text(verify?.command, /\S/) && Array.isArray(verify.args) && verify.args.every(arg => typeof arg === 'string');
// Controlli di una fase, nell'ordine in cui vengono segnalati. seen contiene gli ID delle fasi precedenti.
const STAGE_CHECKS = [
  [(s, seen) => text(s.id, /^[a-zA-Z0-9_-]+$/) && !seen.has(s.id), () => 'ID fase non valido o duplicato.'],
  [(s, seen) => Array.isArray(s.dependsOn) && s.dependsOn.every(d => seen.has(d)), s => 'Dipendenze mancanti, cicliche o fuori ordine: ' + s.id],
  [s => Array.isArray(s.inputs) && Array.isArray(s.outputs) && s.outputs.length > 0, () => 'Input/output di fase non validi.'],
];
// profile, class e rules sono facoltativi: profilo del worker, classe di routing (policy.json) e regole che valgono per la fase
// (senza rules valgono tutte). Fanno parte dell'inputStamp.
const DETAIL_CHECKS = [
  [s => validVerify(s.verify), s => 'Verifica senza comando e args validi: ' + s.id],
  [s => validTimeout(s.verify.timeoutMs), () => 'timeoutMs deve essere tra 1 e 600000.'],
  [s => s.profile === undefined || text(s.profile, /^[\w:.-]+$/), s => 'profile di fase non valido: ' + s.id],
  [s => s.class === undefined || text(s.class, /^[\w-]+$/), s => 'class di fase non valida: ' + s.id],
  [s => s.capabilities === undefined || validCapabilities(s.capabilities), s => 'capabilities non valide: ' + s.id],
  [s => s.rules === undefined || validRules(s.rules), s => 'rules di fase non valide: ' + s.id],
];
function requireAll(checks, s, seen) {
  const failed = checks.find(([passes]) => !passes(s, seen));
  if (failed) throw Error(failed[1](s));
}
const validManifest = data => data.version === 1 && text(data.runId, /^[a-zA-Z0-9_-]+$/) && Array.isArray(data.stages) && data.stages.length > 0;
function validateManifest(root, data) {
  root = fs.realpathSync(root);
  if (!validManifest(data)) throw Error('Manifest ICM non valido.');
  const seen = new Set();
  for (const s of data.stages) {
    requireAll(STAGE_CHECKS, s, seen);
    for (const p of [s.contract, ...s.inputs, ...s.outputs]) filePath(root, p);
    requireAll(DETAIL_CHECKS, s, seen);
    seen.add(s.id);
  }
  if (data.formalPlan !== undefined) filePath(root, data.formalPlan);
  return data;
}
function loadRun(root, name) {
  root = fs.realpathSync(root);
  const manifest = filePath(root, name, true), data = validateManifest(root, readJSON(manifest));
  const dirName = path.relative(root, path.join(path.dirname(manifest), '.state-' + data.runId));
  return { root, manifest, data, stateDir: filePath(root, dirName) };
}
function stage(run, id) {
  const s = run.data.stages.find(s => s.id === id);
  if (!s) throw Error('Fase sconosciuta: ' + id);
  return s;
}
function stateFile(run, id) { return path.join(run.stateDir, id + '.json'); }
function digestFiles(run, files) {
  return Object.fromEntries([...new Set(files)].sort().map(p => [p, hash(fs.readFileSync(filePath(run.root, p, true)))]));
}
// Contenuto comune alle due versioni dell'impronta. Le firme delle dipendenze propagano l'invalidità ai discendenti.
function stampBase(run, s) {
  return { version: run.data.version, runId: run.data.runId, stage: s, files: digestFiles(run, [s.contract, ...s.inputs]),
    dependencies: s.dependsOn.map(d => readJSON(stateFile(run, d)).signature) };
}
// Solo per leggere le ricevute senza stampVersion: non copre regole né file della verifica.
const stampV1 = (run, s) => hash(JSON.stringify(stampBase(run, s)));
const ruleValue = (policy, key) => key.split('.').reduce((node, part) => (node !== null && typeof node === 'object' && Object.hasOwn(node, part) ? node[part] : undefined), policy);
// Regole che valgono per la fase: quelle dichiarate, oppure tutta la policy di routing e la policy formale.
function rulesSnapshot(run, s) {
  const file = filePath(run.root, POLICY_REL);
  if (!s.rules) return { ids: ['*'], digest: hash(JSON.stringify([fs.existsSync(file) ? hash(fs.readFileSync(file)) : 'assente', loadPolicy({ root: run.root }).digest])) };
  const policy = fs.existsSync(file) ? readJSON(file) : null, ids = [...s.rules].sort();
  return { ids, digest: digestOf(ids.map(id => ruleValue(policy, id) ?? null)) };
}
// File del progetto citati dal comando di verifica: se cambiano, la prova va ripetuta.
function verifyFiles(run, s) {
  const isFile = name => { try { return fs.statSync(filePath(run.root, name)).isFile(); } catch { return false; } };
  return digestFiles(run, [s.verify.command, ...s.verify.args].filter(isFile));
}
function inputSnapshot(run, s) {
  const base = stampBase(run, s), extra = { verifyFiles: verifyFiles(run, s), rules: rulesSnapshot(run, s) };
  return { files: base.files, ...extra, stamp: hash(JSON.stringify({ stampVersion: STAMP_VERSION, ...base, ...extra })) };
}
function changedInputFiles(run, s, before) {
  if (!before || typeof before !== 'object' || Array.isArray(before)) return null;
  const current = new Set([s.contract, ...s.inputs]);
  return [...new Set([...Object.keys(before), ...current])].sort().filter(name => {
    if (!current.has(name) || !Object.hasOwn(before, name)) return true;
    try { return before[name] !== digestFiles(run, [name])[name]; }
    catch { return true; }
  });
}
// `memo` (facoltativa) vale solo per una singola valutazione: evita di rivalutare le stesse dipendenze
// per ogni fase di una catena lunga (costo quadratico a ogni prompt) senza cambiare il risultato.
function valid(run, id, memo) {
  if (memo && memo.has(id)) return memo.get(id);
  const result = validUncached(run, id, memo);
  if (memo) memo.set(id, result);
  return result;
}
const PASS = { ok: true, reason: 'pass attuale' };
function verdict(run, s, record, current, version) {
  const outputs = digestFiles(run, s.outputs);
  if (record.inputStamp !== current || JSON.stringify(record.outputs) !== JSON.stringify(outputs)) return { ok: false, reason: 'input, contratto, configurazione o output modificati' };
  return record.signature === signatureOf({ ...version, inputStamp: current, outputs }) ? PASS : { ok: false, reason: 'ricevuta incoerente' };
}
const signatureOf = fields => hash(JSON.stringify(fields));
// Le ricevute v1 dei run chiusi restano leggibili in osservazione: dichiarano pass, ma le regole non sono verificate.
function legacyVerdict(run, s, record) {
  const result = verdict(run, s, record, stampV1(run, s), {});
  if (!result.ok) return result;
  if (loadPolicy({ root: run.root }).effective.mode === 'enforce') return { ok: false, reason: 'ricevuta ICM v1 senza regole: ripetere il check' };
  return { ok: true, legacy: true, reason: 'pass attuale (ricevuta v1, regole non verificate)' };
}
function validUncached(run, id, memo) {
  try {
    const s = stage(run, id);
    for (const d of s.dependsOn) if (!valid(run, d, memo).ok) return { ok: false, reason: 'dipendenza non valida: ' + d };
    const f = stateFile(run, id);
    if (!fs.existsSync(f)) return { ok: false, reason: 'mai verificata' };
    const record = readJSON(f);
    if (record.status !== 'pass') return { ok: false, reason: record.reason || 'verifica fallita' };
    return record.stampVersion === undefined ? legacyVerdict(run, s, record) : verdict(run, s, record, inputSnapshot(run, s).stamp, { stampVersion: STAMP_VERSION });
  } catch (e) { return { ok: false, reason: e.message }; }
}
function status(run) {
  const memo = new Map();
  const stages = run.data.stages.map(s => {
    const result = valid(run, s.id, memo);
    let record = null;
    try { record = readJSON(stateFile(run, s.id)); } catch {}
    const changed = result.ok && record?.inputFiles ? [] : changedInputFiles(run, s, record?.inputFiles);
    const evidence = record ? {
      status: record.status,
      at: record.at || null,
      log: fs.existsSync(path.join(run.stateDir, s.id + '.log')) ? path.relative(run.root, path.join(run.stateDir, s.id + '.log')) : null,
      current: result.ok,
    } : null;
    return {
      id: s.id,
      objective: typeof s.objective === 'string' ? s.objective : null,
      objectiveAvailable: typeof s.objective === 'string',
      ...result,
      evidence,
      changedInputs: changed,
      changeAttribution: 'unavailable',
      nextStep: result.ok ? 'nessuna: fase verificata' : `rileggi contratto e input della fase ${s.id}, poi esegui la verifica dichiarata`,
    };
  });
  const next = stages.find(s => !s.ok) || null;
  const lastValid = [...stages].reverse().find(s => s.ok) || null;
  return {
    runId: run.data.runId,
    objective: typeof run.data.objective === 'string' ? run.data.objective : null,
    objectiveAvailable: typeof run.data.objective === 'string',
    lastValidEvidence: lastValid ? { stage: lastValid.id, ...lastValid.evidence } : null,
    observedChange: next?.changedInputs ?? (next ? 'non disponibile: nessuna impronta precedente per file' : []),
    next: next?.id || null,
    nextStep: next?.nextStep || 'run completato: tutte le fasi hanno una ricevuta valida',
    stages,
  };
}
// Dipendenze, piano formale e file della fase. plan è null con i controlli formali spenti.
function gated(run, id) {
  const s = stage(run, id);
  let decision;
  if (run.data.requireSchedule === true) {
    decision = consult(run, id, { requireAuthority: true });
    if (decision.outcome !== 'ready') throw Object.assign(Error('ICM BLOCCATO ' + id + ': ' + decision.code), { code: decision.code });
  }
  for (const d of s.dependsOn) {
    const result = valid(run, d);
    if (!result.ok) throw Error(`ICM BLOCCATO ${id}: ${d}, ${result.reason}`);
  }
  const plan = decision ? { code: decision.code, schedule: decision.solutionRef } : require('./formal/planner.cjs').gateCheck(run, id, { filePath, passed: d => valid(run, d).ok });
  digestFiles(run, [s.contract, ...s.inputs]);
  return { stage: s, plan };
}
function gate(run, id) { return gated(run, id).stage; }
function consult(run, id, options = {}) {
  const s = stage(run, id);
  if (!options.requireAuthority) for (const dependency of s.dependsOn) if (!valid(run, dependency).ok) return { stage: id, outcome: 'blocked', code: 'FV_DISPATCH_STALE', solutionRef: null };
  return require('./formal/planner.cjs').consultPlan(run, id, { filePath, passed: d => valid(run, d).ok }, options);
}
function save(run, id, record) {
  fs.mkdirSync(run.stateDir, { recursive: true });
  const f = stateFile(run, id), tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n');
  fs.renameSync(tmp, f);
  fs.writeFileSync(path.join(run.stateDir, id + '-check.md'), (record.status === 'pass' ? 'pass' : 'fail: ' + record.reason) + '\n\n' + `Run: ${run.data.runId}\nVerifica: ${id}.log\nData: ${record.at}\n`);
}
// Opt-in (CARONTE_ISOLATION=1): il verificatore passa dal runner confinato. Senza modulo valido si blocca, senza fallback.
function verifySpawn(root) { return require("./isolation-guard.cjs").confinedOrPlain(root, spawnSync); }
// Esegue il verify della fase con l'output nel log. Il runner confinato restituisce il testo invece di scriverlo da sé.
function runVerify(run, s, log) {
  const logFd = fs.openSync(log, 'w');
  try {
    const result = verifySpawn(run.root)(s.verify.command, s.verify.args, { cwd: run.root, shell: false,
      timeout: s.verify.timeoutMs ?? 120000, stdio: ['ignore', logFd, logFd], windowsHide: true });
    if (result.stdout) fs.writeSync(logFd, result.stdout);
    if (result.stderr) fs.writeSync(logFd, result.stderr);
    return result;
  } finally { fs.closeSync(logFd); }
}
function requireSuccess({ error, status }) {
  if (error) throw Error(error.message);
  if (status !== 0) throw Error('comando terminato con exit ' + status);
}
function check(run, id) {
  const s = stage(run, id);
  fs.mkdirSync(run.stateDir, { recursive: true });
  const lock = path.join(run.stateDir, '.lock'), fd = fs.openSync(lock, 'wx');
  try {
    save(run, id, { status: 'fail', reason: 'verifica in corso o interrotta', at: new Date().toISOString() });
    gate(run, id);
    const before = inputSnapshot(run, s), log = path.join(run.stateDir, id + '.log');
    const result = runVerify(run, s, log);
    requireSuccess(result);
    gate(run, id);
    if (before.stamp !== inputSnapshot(run, s).stamp) throw Error('Input modificati durante la verifica; ripetere.');
    const outputs = digestFiles(run, s.outputs);
    const record = { status: 'pass', at: new Date().toISOString(), ...(result.simulated ? { simulated: true } : {}), stampVersion: STAMP_VERSION, inputStamp: before.stamp,
      inputFiles: before.files, verifyFiles: before.verifyFiles, rules: before.rules, outputs,
      signature: signatureOf({ stampVersion: STAMP_VERSION, inputStamp: before.stamp, outputs }) };
    save(run, id, record);
    return { stage: id, status: 'pass', log: path.relative(run.root, log) };
  } catch (e) {
    save(run, id, { status: 'fail', reason: e.message, at: new Date().toISOString() });
    throw e;
  } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
const ACTIONS = {
  status,
  gate(run, id) {
    const { plan } = gated(run, id);
    return { stage: id, ready: true, ...(plan ? { plan } : {}) };
  },
  check,
};
function runAction([action, manifest, id]) {
  if (!Object.hasOwn(ACTIONS, action) || !manifest) throw Error('Uso: node .claude/routing/icm.cjs status|gate|check manifest.json [fase]');
  return ACTIONS[action](loadRun(process.env.CLAUDE_PROJECT_DIR || process.cwd(), manifest), id);
}
function main() {
  try { console.log(JSON.stringify(runAction(process.argv.slice(2)))); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
if (require.main === module) main();
module.exports = { validCapabilities, filePath, validateManifest, loadRun, valid, gate, gated, consult, check, status };
