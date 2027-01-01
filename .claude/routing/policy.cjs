'use strict';
// Policy di delega obbligatoria: classe di lavoro con tetto di modello, risoluzione del modello di qualsiasi agent installato,
// specialista obbligatorio al posto dell'agent generico, run ICM per ogni scrittura e soglie del coordinatore.
// Configurazione in .claude/routing/policy.json; CARONTE_DELEGATION (balanced | strict) sostituisce il campo mode.
// Il routing non si disattiva: il valore off è ignorato e una policy.json mancante blocca le deleghe.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { fsrHome } = require('./caronte-home.cjs');
const lightPath = require('./light-path.cjs');

const MODES = new Set(['balanced', 'strict']);
const GENERIC_AGENTS = ['general-purpose', 'claude'];
const TIERS = [['fable', 4], ['opus', 3], ['sonnet', 2], ['haiku', 1]];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
function policyError(message, reason = 'routing_policy') {
  const error = Error(message);
  error.reason = reason;
  return error;
}
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));

const LIGHT_DEFAULTS = {
  enabled: true,
  minReason: 20,
  thresholds: { balanced: { maxFiles: 4, maxCode: 2 }, strict: { maxFiles: 2, maxCode: 1 } },
  sensitivePrefixes: ['.claude/', '.icm/', '.github/', 'install.cjs', 'previous-files.json', 'package.json'],
  qualityRunners: ['node', 'vitest', 'jest', 'pytest', 'maven'],
  qualityExt: ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.java'],
  docExt: ['.md', '.txt', '.json', '.yml', '.yaml', '.toml'],
};
function mergeLight(custom = {}) {
  const thresholds = { ...LIGHT_DEFAULTS.thresholds, ...custom.thresholds };
  return { ...LIGHT_DEFAULTS, ...custom, thresholds };
}

function readPolicy(root) {
  try { return readJSON(path.join(root, '.claude', 'routing', 'policy.json')); }
  catch (error) {
    if (error.code === 'ENOENT') throw policyError('policy.json mancante in .claude/routing: il routing di Caronte è obbligatorio. Ripristinalo con caronte update o caronte install-project.');
    throw policyError('policy.json non leggibile: ' + error.message);
  }
}
// off non è più ammesso: un CARONTE_DELEGATION=off residuo è ignorato a favore del mode della policy.
function pickMode(value) { return value && value !== 'off' ? value : null; }
function resolveMode(data, env) {
  const mode = pickMode(env.CARONTE_DELEGATION) || pickMode(data.mode) || 'balanced';
  if (!MODES.has(mode)) throw policyError('Modalità di delega non valida: ' + mode + ' (balanced, strict).');
  return mode;
}
function checkShape(data) {
  if (data.version !== 1 || !data.classes || typeof data.classes !== 'object') throw policyError('policy.json non valido.');
}
function checkClassRule(name, cls) {
  if (tierOf(cls.maxModel) === null) throw policyError('Classe senza maxModel valido (haiku, sonnet, opus, fable): ' + name);
  if (cls.maxEffort !== undefined && effortRank(cls.maxEffort) === null) throw policyError('maxEffort non valido nella classe ' + name);
}
function load(root, env = process.env) {
  const data = readPolicy(root);
  const mode = resolveMode(data, env);
  checkShape(data);
  for (const [name, cls] of Object.entries(data.classes)) checkClassRule(name, cls);
  return { ...data, mode, lightPath: mergeLight(data.lightPath) };
}

function tier(model) { return tierOf(model); }
function tierOf(model) {
  if (typeof model !== 'string') return null;
  const m = model.toLowerCase();
  for (const [name, value] of TIERS) if (m.includes(name)) return value;
  return null;
}
function effortRank(value) {
  const i = EFFORTS.indexOf(String(value || '').toLowerCase());
  return i < 0 ? null : i;
}
function frontmatter(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const head = text.replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  if (!head) return null;
  const field = key => head[1].match(new RegExp('^' + key + ':[ \\t]*(.+)$', 'm'))?.[1].trim().replace(/^["']|["']$/g, '');
  // description: valore su una riga, oppure blocco (>, |) o continuazione indentata sulle righe seguenti.
  const lines = head[1].split('\n'), at = lines.findIndex(l => /^description:/.test(l));
  let description = '';
  if (at >= 0) {
    const parts = [lines[at].replace(/^description:[ \t]*/, '').replace(/^[>|][+-]?$/, '')];
    for (let i = at + 1; i < lines.length && /^[ \t]+\S/.test(lines[i]); i++) parts.push(lines[i].trim());
    description = parts.join(' ').trim().replace(/^["']|["']$/g, '');
  }
  return { model: field('model') || null, effort: field('effort') || null, description, file };
}
function configDir(env = process.env) {
  const dir = (env.CLAUDE_CONFIG_DIR || '').trim();
  return dir ? path.resolve(dir.replace(/^~(?=$|[\\/])/, os.homedir())) : path.join(os.homedir(), '.claude');
}
// Cartelle agents dei plugin installati, per nome del plugin (chiave plugin@marketplace di installed_plugins.json).
function pluginAgentDirs(env = process.env) {
  const result = {};
  let data;
  try { data = readJSON(path.join(configDir(env), 'plugins', 'installed_plugins.json')); } catch { return result; }
  for (const [key, entries] of Object.entries(data.plugins || {})) {
    const name = key.split('@')[0];
    for (const e of Array.isArray(entries) ? entries : []) {
      if (typeof e?.installPath === 'string') (result[name] ??= []).push(path.join(e.installPath, 'agents'));
    }
  }
  return result;
}
// Modello ed effort dichiarati da un agent installato. source: project | user | plugin | builtin | unknown.
function agentInfo(root, name, policy = {}, env = process.env) {
  if (typeof name !== 'string' || !/^[\w:.-]+$/.test(name)) return { source: 'unknown', model: null, effort: null };
  const [plugin, agent] = name.includes(':') ? name.split(/:(.*)/s) : [null, name];
  const files = plugin
    ? (pluginAgentDirs(env)[plugin] || []).map(d => path.join(d, agent + '.md'))
    : [path.join(root, '.claude', 'agents', name + '.md'), path.join(configDir(env), 'agents', name + '.md')];
  for (const [i, f] of files.entries()) {
    const info = frontmatter(f);
    if (info) return { ...info, source: plugin ? 'plugin' : i === 0 ? 'project' : 'user' };
  }
  const builtin = policy.builtinModels || {};
  if (Object.hasOwn(builtin, name)) return { source: 'builtin', model: builtin[name], effort: null };
  return { source: 'unknown', model: null, effort: null };
}
// Compatibilità: solo i profili del progetto.
function profileInfo(root, name) {
  const info = frontmatter(path.join(root, '.claude', 'agents', String(name) + '.md'));
  return info && { model: info.model, effort: info.effort };
}
// Modello effettivo: model della chiamata, poi frontmatter; inherit o assente → CLAUDE_CODE_SUBAGENT_MODEL, poi inheritedModel della policy.
function effectiveModel(policy, info, input, env = process.env) {
  if (input.model && input.model !== 'inherit') return { model: input.model, from: 'chiamata' };
  if (info.model && info.model !== 'inherit') return { model: info.model, from: 'agent' };
  if (env.CLAUDE_CODE_SUBAGENT_MODEL) return { model: env.CLAUDE_CODE_SUBAGENT_MODEL, from: 'CLAUDE_CODE_SUBAGENT_MODEL' };
  return { model: policy.inheritedModel || 'opus', from: 'modello ereditato dalla sessione' };
}
// Una ricevuta ICM fallita della fase giustifica l'escalation senza motivazione scritta (cascata low → high).
function failedReceipt(run, stage) {
  if (!run || !stage) return false;
  try {
    const record = readJSON(path.join(run.stateDir, stage.id + '.json'));
    return record.status === 'fail' && record.reason !== 'verifica in corso o interrotta';
  } catch { return false; }
}

// ---- Stato del coordinatore per sessione (sotto la cartella Git, mai versionato) ----
function stateDir(root) {
  const r = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8', timeout: 5000, windowsHide: true });
  if (r.status !== 0) return null;
  return path.join(r.stdout.trim(), 'caronte-routing');
}
function stateFile(root, session) {
  if (typeof session !== 'string' || !session) return null;
  const dir = stateDir(root);
  if (!dir) return null;
  return path.join(dir, 'session-' + crypto.createHash('sha256').update(session).digest('hex').slice(0, 16) + '.json');
}
function readState(root, session) {
  const file = stateFile(root, session);
  if (!file) return null;
  let state = {};
  try { state = readJSON(file); } catch { /* stato nuovo */ }
  return { file, state: { turn: 0, reads: 0, editLines: 0, editFiles: [], nativeFlowAt: 0, ...state } };
}
function writeState({ file, state }) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state) + '\n', { mode: 0o600 });
  try { fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}
// Segna una volta sola la chiave nello stato di sessione: null senza stato, false se già segnata, true alla prima.
function claimOnce(root, session, key) {
  const s = readState(root, session);
  if (!s) return null;
  if (s.state[key]) return false;
  s.state[key] = Date.now();
  writeState(s);
  return true;
}
function cleanupStates(dir, now = Date.now()) {
  try {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (/^session-[0-9a-f]{16}(?:-tree)?\.json$/.test(name) && now - fs.statSync(p).mtimeMs > 3 * 86400000) fs.rmSync(p, { force: true });
    }
  } catch { /* pulizia facoltativa */ }
}

function nativeFlowName(policy, text) {
  const pattern = new RegExp(policy.nativeFlow?.skillPattern || '^ecc:');
  const name = String(text || '').trim().replace(/^\//, '').split(/\s/)[0];
  return name && pattern.test(name) ? name : null;
}
function recentNativeFlow(policy, root, event) {
  const s = readState(root, event.session_id);
  const window = (policy.nativeFlow?.windowMinutes ?? 30) * 60000;
  return Boolean(s && s.state.nativeFlowAt && Date.now() - s.state.nativeFlowAt <= window);
}

// ---- Nessun agent è respinto per nome: il costo si governa con classe e tetto di modello ----
function checkAgentType() {}

// ---- Specialisti: agent generici e candidati specialisti per una classe ----
function genericAgents(policy) {
  return new Set(Array.isArray(policy.genericAgents) ? policy.genericAgents : GENERIC_AGENTS);
}
function isGeneric(policy, name) { return genericAgents(policy).has(name || 'general-purpose'); }
// Scansione di tutti gli agent installati (progetto, utente, plugin ECC) senza dipendere dalla query FSR:
// un agent è candidato se il nome contiene come parola uno degli agentHints della classe.
function scanSpecialists(policy, root, cls, env = process.env) {
  const hints = (policy.classes[cls]?.agentHints || []).map(h => String(h).toLowerCase());
  if (!hints.length) return [];
  const words = text => new Set(String(text).toLowerCase().match(/[a-z0-9]+/g) || []);
  return listAgents(root, policy, env).filter(a => {
    if (isGeneric(policy, a.name) || a.source === 'unknown' || a.source === 'builtin') return false;
    // Solo il nome: le descrizioni citano parole come build o review anche per agent di altri ruoli (falsi positivi).
    const w = words(a.name);
    return hints.some(h => w.has(h));
  }).map(a => a.name);
}
// Specialisti installati per la classe: nomi citati in preferred/specialists della classe più gli agent trovati da FSR,
// esclusi i generici, gli agent non installati e quelli oltre il tetto di modello della classe.
function specialistsFor(policy, root, cls, fsrAgents = [], env = process.env) {
  const rule = policy.classes[cls] || {};
  const named = [...(rule.specialists || []), ...(rule.preferred || [])].flatMap(text => String(text).match(/[\w][\w:.-]*[\w]/g) || []);
  const found = [];
  for (const name of new Set([...named, ...fsrAgents, ...scanSpecialists(policy, root, cls, env)])) {
    if (isGeneric(policy, name)) continue;
    const info = agentInfo(root, name, policy, env);
    if (info.source === 'unknown') continue;
    const eff = effectiveModel(policy, info, {}, env);
    if (tierOf(eff.model) !== null && tierOf(eff.model) > tierOf(rule.maxModel)) continue;
    found.push(name);
  }
  return found;
}

// ---- Dopo il parsing del brief: classe, profilo, specialista, modello, fase ICM ----
// Valuta senza scrivere sul debito: gli effetti li scrive delivery.authorize insieme alla delega.
function writeGate(policy, root, { meta, plan, objective, activeRuns }, run, env, options) {
  return lightPath.evaluate(policy, root, { light: meta.LAVORO_LEGGERO, remedy: meta.RIMEDIO }, plan,
    { run, stage: meta.ICM_STAGE, objective, mode: policy.mode, activeRuns }, env, options);
}
// Gate anticipato: dinieghi senza ICM che non scrivono stato (marcatore assente, o marcatore insieme a ICM).
function needsEarlyGate(write, meta) {
  if (!write) return false;
  if (meta.LAVORO_LEGGERO === undefined) return !meta.ICM_RUN || !meta.ICM_STAGE;
  return !!meta.ICM_RUN;
}
function checkStage(stage, profile, plan) {
  if (stage?.profile && stage.profile !== profile) {
    throw policyError(`La fase ${stage.id} è assegnata a ${stage.profile}: usa quel profilo o aggiorna il manifest (la ricevuta della fase verrà invalidata).`, 'icm_gate');
  }
  if (stage && plan) {
    const outputs = new Set(stage.outputs);
    const outside = plan.files.filter(f => !outputs.has(f));
    if (outside.length) throw policyError(`Il piano ${plan.id} modifica file non dichiarati negli output della fase ${stage.id}: ${outside.join(', ')}.`, 'icm_gate');
  }
}
function resolveClass(policy, constraints, stage) {
  const classes = Object.keys(policy.classes);
  const cls = constraints.ROUTING || stage?.class;
  if (!cls) throw policyError(`Indica in VINCOLI ROUTING: <classe> (${classes.join(', ')}). Qualsiasi agent installato è ammesso entro il tetto di modello della classe.`);
  if (!Object.hasOwn(policy.classes, cls)) throw policyError(`Classe di routing sconosciuta: ${cls}. Classi: ${classes.join(', ')}.`);
  return cls;
}
// Specialista obbligatorio: un agent generico è negato se esiste uno specialista installato per la classe.
function checkSpecialist(policy, root, cls, name, fsrAgents, env) {
  if (!isGeneric(policy, name)) return;
  const specialists = specialistsFor(policy, root, cls, fsrAgents, env);
  if (specialists.length) {
    throw policyError(`${name} è un agent generico: per la classe ${cls} usa uno specialista installato (${specialists.join(', ')}). ` +
      'Gli agent generici sono ammessi solo quando nessuno specialista copre la classe.', 'specialist_required');
  }
}
function modelOver(rule, cls, eff) {
  return tierOf(eff.model) !== null && tierOf(eff.model) > tierOf(rule.maxModel) ? `modello ${eff.model} (${eff.from}) oltre il tetto ${rule.maxModel} della classe ${cls}` : null;
}
function effortOver(rule, cls, effort) {
  return rule.maxEffort && effort && effortRank(effort) !== null && effortRank(effort) > effortRank(rule.maxEffort) ? `effort ${effort} oltre il tetto ${rule.maxEffort} della classe ${cls}` : null;
}
function requestedModelOver(input, info) {
  return input.model && tierOf(input.model) !== null && tierOf(info.model) !== null && tierOf(input.model) > tierOf(info.model) ? `modello ${input.model} superiore a quello dell'agent (${info.model})` : null;
}
function requestedEffortOver(input, info) {
  return input.effort && effortRank(input.effort) !== null && effortRank(info.effort) !== null && effortRank(input.effort) > effortRank(info.effort) ? `effort ${input.effort} superiore a quello dell'agent (${info.effort})` : null;
}
function checkModel(policy, root, { input, name, cls, constraints, run, stage }, env) {
  const rule = policy.classes[cls], info = agentInfo(root, name, policy, env);
  const eff = effectiveModel(policy, info, input, env);
  const effort = input.effort || info.effort;
  const justified = (constraints.ESCALATION && constraints.ESCALATION.length >= 20) || failedReceipt(run, stage);
  const over = [modelOver(rule, cls, eff), effortOver(rule, cls, effort), requestedModelOver(input, info), requestedEffortOver(input, info)].filter(Boolean);
  if (over.length && !justified) {
    throw policyError(`${name}: ${over.join('; ')}. Passa nella chiamata model: ${rule.maxModel}${rule.maxEffort ? ' ed effort: ' + rule.maxEffort : ''}, ` +
      'oppure aggiungi in VINCOLI ESCALATION: <tentativo precedente e nuova evidenza>. In una fase ICM una ricevuta check fallita vale come motivazione.');
  }
  return eff;
}
// Controlli di profilo condivisi tra routing e catalogo del planner.
function checkProfile(policy, root, { input = {}, name, cls, constraints = {}, run, stage, fsrAgents = [] }, env = process.env) {
  checkSpecialist(policy, root, cls, name, fsrAgents, env);
  return checkModel(policy, root, { input, name, cls, constraints, run, stage }, env);
}
function stageProfiles(root, policy, stage, env = process.env) {
  const agents = listAgents(root, policy, env);
  if (!stage.class) throw Object.assign(Error('Classe di routing assente per la fase ' + stage.id + ': non è possibile autorizzare il profilo.'), { code: 'FV_PROFILE_CLASS_REQUIRED', stageId: stage.id });
  const cls = resolveClass(policy, {}, stage);
  return agents.filter(agent => {
    try { checkProfile(policy, root, { name: agent.name, cls, stage }, env); return true; }
    catch { return false; }
  }).map(agent => agent.name);
}
// Limiti di scrittura per livello di modello (es. haiku: pochi file e test mirato obbligatorio).
function levelOf(eff) { return TIERS.find(([, v]) => v === tierOf(eff.model))?.[0]; }
function limitsFor(policy, level) { return level && policy.writeLimits?.[level]; }
function checkWriteLimits(policy, eff, plan) {
  const level = levelOf(eff), limits = limitsFor(policy, level);
  if (!limits || !plan) return;
  if (limits.maxFiles !== undefined && plan.files.length > limits.maxFiles) {
    throw policyError(`Un worker ${level} accetta al massimo ${limits.maxFiles} file per piano (${plan.files.length} dichiarati): usa un agent Sonnet o dividi il lavoro in fasi.`);
  }
  if (limits.requireTests && !plan.tests?.length) throw policyError(`Un worker ${level} richiede un test mirato nel piano: senza test usa un agent Sonnet.`);
}
function assertPolicyStable(policy, root, env) {
  const { digestOf } = require('./formal/config.cjs');
  if (digestOf(load(root, env)) !== digestOf(policy)) throw Object.assign(Error('Policy di routing cambiata durante l’ammissione.'), { code: 'FV_POLICY_CHANGED' });
}
function checkRouting(policy, root, event, ctx, env = process.env) {
  const { constraints, meta, stage, run, plan, schedulePlan, fsrAgents } = ctx;
  const input = event.tool_input || {};
  const profile = input.subagent_type;
  const write = constraints.CAPABILITY === 'write' || constraints.REVIEW_ID !== undefined;
  if (write && run) {
    const missing = run.data.stages.find(item => !item.class);
    if (missing) throw Object.assign(Error('Classe di routing assente per la fase ' + missing.id + ': impossibile autorizzare il profilo.'), { code: 'FV_PROFILE_CLASS_REQUIRED', stageId: missing.id });
  }
  // ICM obbligatorio: ogni delega di scrittura appartiene a una fase di un run ICM, oppure al percorso leggero.
  if (meta.ICM_SKIP !== undefined) {
    throw policyError('ICM_SKIP non è più ammesso: la metodologia ICM è obbligatoria. Collega la delega a una fase con ICM_RUN e ICM_STAGE in INPUT.', 'icm_gate');
  }
  if (meta.LAVORO_LEGGERO !== undefined && (meta.ICM_RUN !== undefined || meta.ICM_STAGE !== undefined)) {
    throw policyError('Usa LAVORO_LEGGERO oppure ICM_RUN/ICM_STAGE, non entrambi.', 'icm_gate');
  }
  if (needsEarlyGate(write, meta)) writeGate(policy, root, ctx, meta.LAVORO_LEGGERO === undefined ? undefined : meta.ICM_RUN, env);
  checkStage(stage, profile, plan);
  const cls = resolveClass(policy, constraints, stage);
  const name = profile || 'general-purpose';
  const eff = checkProfile(policy, root, { input, name, cls, constraints, run, stage, fsrAgents }, env);
  checkWriteLimits(policy, eff, plan);
  const checkAccess = () => { if (run && stage) require('./formal/planner.cjs').assertTaskAccess(run, stage.id, name, write, require('./icm.cjs').filePath, schedulePlan?.schedule); };
  checkAccess();
  if (!write) return undefined;
  const checkPolicy = () => assertPolicyStable(policy, root, env);
  writeGate(policy, root, ctx, meta.ICM_RUN, env);
  // Anche l'accesso viene ricontrollato prima dell'ammissione sotto lock.
  return () => { checkPolicy(); checkAccess(); return writeGate(policy, root, ctx, meta.ICM_RUN, env, { settle: false }); };
}
// ---- Run ICM aperti sotto .icm (profondità massima 3) ----
function findManifests(root) {
  const base = path.join(root, '.icm'), found = [];
  (function walk(dir, depth) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isFile() && e.name === 'run.json') found.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join('/'));
      else if (e.isDirectory() && depth < 3 && !e.name.startsWith('.state-') && e.name !== 'output') walk(path.join(dir, e.name), depth + 1);
    }
  })(base, 1);
  return found.sort();
}
function activeRuns(root) {
  const { loadRun, status } = require('./icm.cjs');
  const result = [];
  for (const manifest of findManifests(root)) {
    try {
      const run = loadRun(root, manifest), s = status(run);
      if (!s.next) continue;
      const stage = run.data.stages.find(x => x.id === s.next);
      result.push({ manifest, runId: s.runId, next: s.next, profile: stage.profile || null, class: stage.class || null });
    } catch { /* un manifest non valido viene segnalato da status, non qui */ }
  }
  return result;
}

// ---- Coordinatore: soglie di lettura e modifica diretta ----
function lineCount(text) { return typeof text === 'string' && text.length ? text.split('\n').length : 0; }
function changedLines(event, absolute) {
  const input = event.tool_input || {};
  switch (event.tool_name) {
    case 'Edit': return Math.max(lineCount(input.old_string), lineCount(input.new_string));
    case 'MultiEdit': return (input.edits || []).reduce((n, e) => n + Math.max(lineCount(e.old_string), lineCount(e.new_string)), 0);
    case 'NotebookEdit': return Math.max(1, lineCount(input.new_source));
    case 'Write': {
      const next = String(input.content || '').split('\n');
      let before = [];
      try { before = fs.readFileSync(absolute, 'utf8').split('\n'); } catch { /* file nuovo */ }
      const old = new Set(before), now = new Set(next);
      return Math.max(next.filter(l => !old.has(l)).length, before.filter(l => !now.has(l)).length);
    }
    default: return 0;
  }
}
function projectRelative(root, event, target) {
  if (typeof target !== 'string' || !target) return null;
  let base;
  try { base = fs.realpathSync(root); } catch { base = path.resolve(root); }
  const absolute = path.resolve(event.cwd || base, target);
  const rel = path.relative(base, absolute);
  if (!rel) return { absolute, rel: '.' };
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return { absolute, rel: null };
  return { absolute, rel: rel.split(path.sep).join('/') };
}
// Letture ed estensioni esenti dai limiti. Per le scritture valgono exemptWritePrefixes/exemptWriteExtensions, se presenti:
// solo i file di controllo che soltanto il coordinatore può scrivere (.icm, .git, .claude/routing, .claude/hooks, settings) restano liberi.
function exempt(policy, rel, write = false) {
  const c = policy.coordinator || {};
  const prefixes = (write && c.exemptWritePrefixes) || c.exemptPrefixes || [];
  const extensions = (write && c.exemptWriteExtensions) || c.exemptExtensions || [];
  return prefixes.some(p => rel.startsWith(p)) || extensions.some(x => rel.toLowerCase().endsWith(x));
}
function coordinatorLimits(policy) {
  return policy.coordinator?.[policy.mode] || { maxEditLines: Infinity, maxEditFiles: Infinity, maxReads: Infinity };
}

// ---- Runner PTC locale (tools/ptc-local): ogni invocazione costa una lettura del coordinatore, qualunque sia il numero di chiamate interne ----
// Il runner accoda {at, calls, planHash} a <git-dir>/claude-routing-work/ptc-local/calls.jsonl; ptcSeenOffset, la posizione già letta, evita doppi conteggi.
// Qualsiasi comando che nomini il runner (anche con ;, |, $(), cd o ./) conta come avvio del runner.
const PTC_RUNNER = /ptc-local\.cjs/;
// Tool MCP del runner (server "ptc"): negato sempre al coordinatore (ptc_scope). ptc_validate non costa letture.
const PTC_MCP_RUN = 'mcp__ptc__ptc_run';
const PTC_SCOPE_MESSAGE = "Il coordinatore non usa mcp__ptc__ptc_run: con Bash la misura non mostra vantaggio. Delega l'aggregazione (icm_summary, file_stats, multi_grep) a ricerca-haiku (ROUTING: ricerca) oppure usa Read, Grep o Glob.";
function isPtcRecord(line) {
  try {
    const r = JSON.parse(line);
    return Number.isFinite(r?.at) && Number.isInteger(r.calls) && r.calls >= 0;
  } catch { return false; }
}
function ptcLog(holder) {
  try { return fs.readFileSync(path.join(path.dirname(path.dirname(holder.file)), 'claude-routing-work', 'ptc-local', 'calls.jsonl')); } catch { return Buffer.alloc(0); }
}
// Conta le righe complete aggiunte dopo ptcSeenOffset (1 lettura ciascuna) e lo avanza: due chiamate nello stesso istante
// contano entrambe. Senza posizione parte dalla fine (niente addebiti retroattivi); un log più corto è stato rifatto e riparte da capo.
function pendingPtcRuns(holder) {
  const { state } = holder, log = ptcLog(holder);
  const end = log.lastIndexOf(10) + 1;
  const from = typeof state.ptcSeenOffset !== 'number' ? end : state.ptcSeenOffset > log.length ? 0 : state.ptcSeenOffset;
  state.ptcSeenOffset = Math.max(from, end);
  return log.subarray(from, end).toString('utf8').split('\n').filter(isPtcRecord).length;
}
function readBudgetError(policy, limits) {
  return policyError(`Il coordinatore ha superato ${limits.maxReads} letture dirette dall'ultima delega in questo turno (policy ${policy.mode}). ` +
    'Affida l\'esplorazione a ricerca-haiku o a un altro agent Haiku con un brief (ROUTING: ricerca) e lavora sui riferimenti restituiti; ' +
    'le letture sotto .icm, .claude e .git (diff di review) restano libere; le chiamate interne del runner PTC locale contano come letture. ' +
    'Il coordinatore non usa mcp__ptc__ptc_run: per aggregazioni (icm_summary, file_stats, multi_grep) delega a un agent di sola lettura.', 'coordinator_budget');
}
function coordinatorRead(policy, root, event, holder, limits) {
  const input = event.tool_input || {};
  const target = projectRelative(root, event, input.file_path || input.path || '.');
  if (target && (!target.rel || exempt(policy, target.rel))) return;
  holder.state.reads += 1;
  writeState(holder);
  if (holder.state.reads > limits.maxReads) throw readBudgetError(policy, limits);
}
// Bash non conta come lettura: nega solo un nuovo avvio del runner PTC a budget già esaurito.
function coordinatorBash(policy, event, holder, limits) {
  if (PTC_RUNNER.test(String(event.tool_input?.command || '')) && holder.state.reads >= limits.maxReads) throw readBudgetError(policy, limits);
}
// File del progetto toccato da una modifica diretta del coordinatore, o null se esente o fuori dal progetto.
function editTarget(policy, root, event) {
  const input = event.tool_input || {};
  const target = projectRelative(root, event, input.file_path ?? input.notebook_path);
  return target?.rel && !exempt(policy, target.rel, true) ? target : null;
}
function coordinatorEdit(policy, root, event, holder, limits) {
  const { state } = holder, target = editTarget(policy, root, event);
  if (!target) return;
  const lines = changedLines(event, target.absolute);
  const files = new Set(state.editFiles); files.add(target.rel);
  if (state.editLines + lines > limits.maxEditLines || files.size > limits.maxEditFiles) {
    throw policyError(`Modifica diretta oltre la soglia del coordinatore (${state.editLines + lines}/${limits.maxEditLines} righe, ${files.size}/${limits.maxEditFiles} file in questo turno, policy ${policy.mode}). ` +
      'Prepara il piano con node .claude/routing/delivery.cjs plan e delega con ROUTING: <classe> a un agent entro il tetto della classe, ' +
      'preferendo lo specialista installato più adatto. In un run ICM usa il profile della fase.', 'coordinator_budget');
  }
  state.editLines += lines; state.editFiles = [...files];
  writeState(holder);
}
// In balanced una procedura ECC nativa avviata da poco (es. /ecc:tdd) segue le proprie regole nel thread principale.
function inNativeFlow(policy, state) {
  const window = (policy.nativeFlow?.windowMinutes ?? 30) * 60000;
  return policy.mode === 'balanced' && Boolean(state.nativeFlowAt) && Date.now() - state.nativeFlowAt <= window;
}
const COORDINATOR_CHECKS = {
  Read: coordinatorRead, Grep: coordinatorRead, Bash: (policy, root, event, holder, limits) => coordinatorBash(policy, event, holder, limits),
  Edit: coordinatorEdit, Write: coordinatorEdit, MultiEdit: coordinatorEdit, NotebookEdit: coordinatorEdit,
};
function coordinatorPre(policy, root, event) {
  if (event.agent_id) return;
  // ptc_run è negato sempre al coordinatore (anche con reads 0, in nativeFlow e senza stato): con Bash la misura non mostra vantaggio.
  if (event.tool_name === PTC_MCP_RUN) throw policyError(PTC_SCOPE_MESSAGE, 'ptc_scope');
  const holder = readState(root, event.session_id);
  // La finestra nativeFlow si apre solo da un comando digitato dall'utente (newTurn): una Skill chiamata dal modello non la apre.
  if (!holder || event.tool_name === 'Skill') return;
  // Le chiamate PTC dentro la finestra nativeFlow non si addebitano, ma il marcatore avanza.
  const pending = pendingPtcRuns(holder), flow = inNativeFlow(policy, holder.state);
  if (!flow) holder.state.reads += pending;
  writeState(holder);
  const check = flow ? null : COORDINATOR_CHECKS[event.tool_name];
  if (check) check(policy, root, event, holder, coordinatorLimits(policy));
}
function coordinatorPost(policy, root, event) {
  if (event.agent_id || !['Agent', 'Task'].includes(event.tool_name)) return;
  const holder = readState(root, event.session_id);
  if (!holder) return;
  holder.state.reads = 0;
  pendingPtcRuns(holder);
  writeState(holder);
}
function newTurn(policy, root, event) {
  const holder = readState(root, event.session_id);
  if (!holder) return;
  cleanupStates(path.dirname(holder.file));
  const flow = nativeFlowName(policy, event.prompt);
  pendingPtcRuns(holder);
  holder.state = { ...holder.state, turn: holder.state.turn + 1, reads: 0, editLines: 0, editFiles: [], ...(flow ? { nativeFlowAt: Date.now() } : {}) };
  writeState(holder);
}

// ---- Controllo di fine turno: vede anche le scritture fatte da shell (sed -i, node, redirezioni) ----
// FSR scrive questo database dagli hook della sessione, anche durante un turno di sola lettura.
function fsrLearningPaths(root, env) {
  const database = projectRelative(root, { cwd: root }, path.resolve(root, fsrHome(root, env), 'learning', 'reviews.sqlite3'))?.rel;
  return database ? ['', '-journal', '-wal', '-shm'].map(suffix => database + suffix) : [];
}
// Albero del worktree, calcolato su una copia dell'indice reale senza i file di stato SQLite di FSR.
function workTree(root, env = process.env) {
  const git = (args, extra = {}) => spawnSync('git', args, {
    cwd: root, env: { ...env, ...extra }, encoding: 'utf8', timeout: 12000, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
  });
  let dir;
  try {
    const located = git(['rev-parse', '--git-path', 'index']);
    if (located.status !== 0) return null;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-tree-'));
    const index = path.join(dir, 'index');
    try { fs.copyFileSync(path.resolve(root, located.stdout.trim()), index); } catch { /* senza indice: parte da vuoto */ }
    const extra = { GIT_INDEX_FILE: index };
    const exclude = process.platform === 'win32' ? ':(exclude,top,literal,icase)' : ':(exclude,top,literal)';
    const statePaths = fsrLearningPaths(root, env).map(file => exclude + file);
    if (git(['add', '-A', '--', '.', ...statePaths], extra).status !== 0) return null;
    const written = git(['write-tree'], extra);
    return written.status === 0 ? written.stdout.trim() : null;
  } catch { return null; } finally { if (dir) fs.rmSync(dir, { recursive: true, force: true }); }
}
function treeFile(root, session) {
  const file = stateFile(root, session);
  return file && file.replace(/\.json$/, '-tree.json');
}
// Salva la baseline: a ogni prompt dell'utente e dopo ogni delega (le modifiche dei worker non sono del coordinatore).
function markBaseline(root, event, env = process.env) {
  const file = treeFile(root, event.session_id);
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeTreeState(file, { tree: workTree(root, env), blocked: false });
}
function writeTreeState(file, state) {
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state) + '\n', { mode: 0o600 });
  try { fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}
// Baseline ancora utilizzabile: assente, illeggibile o già usata per un blocco vale null.
function openBaseline(file) {
  try {
    const saved = readJSON(file);
    return saved.tree && !saved.blocked ? saved : null;
  } catch { return null; }
}
function pathKey(rel) { return process.platform === 'win32' ? rel.toLowerCase() : rel; }
function parseNumstat(entry) {
  const [added, removed, ...name] = entry.split('\t');
  return { rel: name.join('\t'), lines: (Number(added) || 0) + (Number(removed) || 0) };
}
function diffTrees(root, from, to) {
  const diff = spawnSync('git', ['--literal-pathspecs', 'diff-tree', '-r', '-z', '--numstat', from, to], {
    cwd: root, encoding: 'utf8', timeout: 12000, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
  });
  return diff.status === 0 ? diff.stdout.split('\0').filter(Boolean).map(parseNumstat) : [];
}
function coordinatorChanges(policy, root, env, from, to) {
  const statePaths = new Set(fsrLearningPaths(root, env).map(pathKey));
  return diffTrees(root, from, to).filter(f => !statePaths.has(pathKey(f.rel)) && !exempt(policy, f.rel, true));
}
// Restituisce il motivo del blocco se il worktree cambia oltre le soglie dopo l’ultima baseline.
function stopCheck(policy, root, event, env = process.env) {
  if (event.agent_id) return null;
  const file = treeFile(root, event.session_id);
  const saved = file && openBaseline(file);
  if (!saved) return null;
  if (policy.mode === 'balanced' && recentNativeFlow(policy, root, event)) return null;
  const now = workTree(root, env);
  if (!now) return null;
  const changed = coordinatorChanges(policy, root, env, saved.tree, now);
  const limits = coordinatorLimits(policy);
  const lines = changed.reduce((sum, f) => sum + f.lines, 0);
  if (changed.length <= limits.maxEditFiles && lines <= limits.maxEditLines) return null;
  writeTreeState(file, { ...saved, blocked: true });
  return blockReason(policy, limits, changed, lines);
}
function blockReason(policy, limits, changed, lines) {
  const list = changed.slice(0, 8).map(f => f.rel).join(', ') + (changed.length > 8 ? ` e altri ${changed.length - 8}` : '');
  return `Durante il turno sono cambiati ${changed.length} file (${lines} righe cambiate; soglia ${limits.maxEditFiles} file e ${limits.maxEditLines} righe, policy ${policy.mode}) fuori dalle deleghe osservate: ${list}. ` +
    'Controlla git status e git diff per distinguere scritture da shell e modifiche concorrenti. ' +
    'Il lavoro su file del repository va delegato: piano node .claude/routing/delivery.cjs plan, fase ICM (ICM_RUN/ICM_STAGE) e ROUTING: <classe> verso lo specialista adatto. ' +
    'Un ciclo di misure si delega con un solo brief (itera fino al criterio, riporta la tabella) o come fase ICM dedicata. ' +
    'Ripeti il lavoro tramite un worker o annulla le modifiche; se è un\'eccezione voluta dall\'utente, dillo esplicitamente. Questo controllo non si ripete nello stesso turno.';
}

// ---- Classificatore deterministico per il suggerimento all'invio del prompt ----
function normalize(text) { return ' ' + String(text).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}#+\-]+/gu, ' ') + ' '; }
function matches(text, keyword) { return text.includes(' ' + normalize(keyword).trim() + ' '); }
function classify(policy, prompt) {
  const text = normalize(prompt);
  let best = null;
  for (const [name, cls] of Object.entries(policy.classes)) {
    const score = (cls.keywords || []).filter(k => matches(text, k)).length;
    if (score && (!best || score > best.score)) best = { name, score, profiles: cls.preferred || [], maxModel: cls.maxModel, maxEffort: cls.maxEffort };
  }
  const large = policy.largeTask || {};
  const paths = (String(prompt).match(/[\w.-]+\/[\w./-]+|\b[\w-]+\.(?:c?js|ts|tsx|py|java|cs|go|rs|md|json)\b/g) || []).length;
  const isLarge = (large.keywords || []).some(k => matches(text, k)) ||
    paths >= (large.minPaths ?? 5) || String(prompt).length >= (large.minLength ?? 1200);
  return { class: best?.name || null, profiles: best?.profiles || [], maxModel: best?.maxModel || null, maxEffort: best?.maxEffort || null, size: isLarge ? 'large' : paths <= 1 && String(prompt).length < 160 ? 'small' : 'standard' };
}
const HINT_OBLIGATIONS = 'obblighi: ogni delega di scrittura in una fase ICM (ICM_RUN, ICM_STAGE) oppure, entro le soglie del percorso leggero, LAVORO_LEGGERO con piano e test mirato; le soglie misurano l\'estensione del piano, non la difficoltà: per un lavoro difficile ma piccolo scegli ICM; specialista al posto degli agent generici, ECC_QUERY ed ECC_TOOLS dagli strumenti FSR';
function hintable(prompt) { return typeof prompt === 'string' && Boolean(prompt.trim()) && !prompt.trim().startsWith('/'); }
function classHint(c) {
  return `classe probabile «${c.class}» (ROUTING: ${c.class}): qualsiasi agent fino a ${c.maxModel}${c.maxEffort ? '/' + c.maxEffort : ''}; preferisci lo specialista installato più adatto, altrimenti ${c.profiles.join(' o ')}`;
}
function sizeHint(c) {
  if (c.size === 'large') return 'lavoro ampio: prepara un run ICM (skill sviluppo-icm) con profile e class per fase, decisione-opus solo per la fase di scelta';
  if (c.size === 'small' && c.class && ['meccanica', 'ricerca'].includes(c.class)) return 'se resta entro le soglie del coordinatore eseguilo direttamente';
  return null;
}
function runHint(r) { return `run ICM aperto ${r.manifest}: prossima fase ${r.next}${r.profile ? ' → ' + r.profile : ''}`; }
function routingHint(policy, root, prompt) {
  if (!hintable(prompt)) return null;
  const c = classify(policy, prompt), runs = activeRuns(root), parts = [];
  if (c.class) parts.push(classHint(c));
  const size = sizeHint(c);
  if (size) parts.push(size);
  for (const r of runs) parts.push(runHint(r));
  if (c.class) parts.push(HINT_OBLIGATIONS);
  if (!parts.length) return null;
  const l = coordinatorLimits(policy);
  return `Routing Caronte (${policy.mode}): ${parts.join('; ')}. Soglie dirette del coordinatore per turno: ${l.maxEditLines} righe, ${l.maxEditFiles} file, ${l.maxReads} letture.`;
}

// ---- Elenco degli agent installati con modello effettivo e classi ammesse ----
function listAgents(root, policy, env = process.env) {
  const names = new Set(['general-purpose', 'Explore', 'Plan', ...Object.keys(policy.builtinModels || {})]);
  const scan = (dir, prefix = '') => { try { for (const f of fs.readdirSync(dir)) if (f.endsWith('.md')) names.add(prefix + f.slice(0, -3)); } catch { /* cartella assente */ } };
  scan(path.join(root, '.claude', 'agents'));
  scan(path.join(configDir(env), 'agents'));
  for (const [plugin, dirs] of Object.entries(pluginAgentDirs(env))) for (const d of dirs) scan(d, plugin + ':');
  return [...names].sort().map(name => {
    const info = agentInfo(root, name, policy, env), eff = effectiveModel(policy, info, {}, env);
    const classes = Object.entries(policy.classes).filter(([, c]) => tierOf(eff.model) === null || tierOf(eff.model) <= tierOf(c.maxModel)).map(([n]) => n);
    return { name, source: info.source, model: eff.model, modelFrom: eff.from, effort: info.effort, classes };
  });
}
if (require.main === module) {
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const policy = load(root);
  if (!policy) console.log('Policy di delega disattivata.');
  else for (const a of listAgents(root, policy)) console.log(`${a.name.padEnd(36)} ${String(a.model).padEnd(20)} ${a.source.padEnd(8)} ${a.classes.join(', ')}`);
}

module.exports = {
  load, assertPolicyStable, tier, effortRank, profileInfo, stageProfiles, checkProfile, agentInfo, effectiveModel, listAgents, checkAgentType, checkRouting, needsEarlyGate, checkStage, resolveClass, checkSpecialist, checkModel, checkWriteLimits, mergeLight, requestedModelOver, requestedEffortOver, activeRuns, findManifests,
  coordinatorPre, coordinatorPost, newTurn, classify, routingHint, readState, claimOnce, nativeFlowName, recentNativeFlow, policyError,
  isGeneric, specialistsFor, workTree, treeFile, markBaseline, stopCheck,
};
