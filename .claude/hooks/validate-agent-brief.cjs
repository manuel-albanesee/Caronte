const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { toolEvent } = require('../routing/telemetry.cjs');
const { gated, loadRun, filePath, valid } = require('../routing/icm.cjs');
const { authorize, writingProfiles, readingProfiles, eccFull, isKitProfile, isManagedWorker, loadPlan, ARCHITECT_PROFILE, registerArchitectRun } = require('../routing/delivery.cjs');
const policyRules = require('../routing/policy.cjs');
const attempts = require('../routing/attempts.cjs');
const fields = ['OBIETTIVO', 'INPUT', 'FATTI', 'VINCOLI', 'USCITA', 'VERIFICA'];
const empty = /^(?:todo|tbd|n\/?a|da (?:definire|compilare)|placeholder|\.{3}|…|\?|<[^>]+>|\{[^}]+\})[.!]?$/i;
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^(OBIETTIVO|INPUT|FATTI|VINCOLI|USCITA|VERIFICA):(.*)$/;
function inFence(state, line, mark) {
  state.sections[state.current].push(line);
  const { char, length } = state.fence;
  if (mark && mark[1][0] === char && mark[1].length >= length && !mark[2].trim()) state.fence = null;
}
function openFence(state, mark, line) {
  if (!state.current) throw Error('Inizia con OBIETTIVO:.');
  state.fence = { char: mark[1][0], length: mark[1].length };
  state.sections[state.current].push(line);
}
function openSection(state, h) {
  if (h[1] !== fields[Object.keys(state.sections).length]) throw Error('Campi duplicati o fuori ordine.');
  state.current = h[1]; state.sections[h[1]] = [h[2]];
}
function scanLine(state, line) {
  const mark = line.match(FENCE_LINE);
  if (state.fence) return inFence(state, line, mark);
  if (mark) return openFence(state, mark, line);
  const h = line.match(HEADING);
  if (h) return openSection(state, h);
  if (state.current) state.sections[state.current].push(line);
  else if (line.trim()) throw Error('Inizia con OBIETTIVO:.');
}
// Sezioni grezze presenti nel prompt; lancia solo per una struttura illeggibile.
function scanSections(prompt) {
  if (typeof prompt !== 'string') throw Error('Il prompt deve essere testo.');
  const state = { sections: {}, current: undefined, fence: null };
  for (const line of prompt.replace(/\r\n?/g, '\n').trim().split('\n')) scanLine(state, line);
  if (state.fence) throw Error('Blocco di codice non chiuso.');
  for (const key of Object.keys(state.sections)) state.sections[key] = state.sections[key].join('\n').trim();
  return state.sections;
}
function emptySection(key, value) {
  const placeholder = !value || empty.test(value);
  const nothing = !['INPUT', 'FATTI', 'VINCOLI'].includes(key) && /^nessuno[.!]?$/i.test(value);
  return placeholder || nothing ? 'Completa ' + key + ' con informazioni concrete.' : null;
}
function parseBrief(prompt) {
  const sections = scanSections(prompt);
  if (Object.keys(sections).length !== fields.length) throw Error('Mancano campi obbligatori.');
  for (const key of fields) {
    const message = emptySection(key, sections[key]);
    if (message) throw Error(message);
  }
  return sections;
}
// Una recinzione è una serie di un solo carattere: la chiude una serie dello stesso carattere, non più corta, senza testo dopo.
function closesFence(mark, fence) { return Boolean(mark) && mark[1].startsWith(fence) && !mark[2].trim(); }
function metadataLine(line, keys) { return line.match(new RegExp('^(' + keys.join('|') + '):[ \\t]*(.*)$')); }
function inputMetadata(section, keys = ['INPUT_FILES', 'ICM_RUN', 'ICM_STAGE', 'ECC_TOOLS', 'ECC_QUERY', 'ICM_SKIP', 'FSR_SKIP', 'LAVORO_LEGGERO', 'RIMEDIO', 'PREMESSA', 'RIUSO']) {
  const meta = {}; let fence;
  for (const line of section.split('\n')) {
    const mark = line.match(FENCE_LINE);
    if (fence) { if (closesFence(mark, fence)) fence = null; continue; }
    if (mark) { fence = mark[1]; continue; }
    const m = metadataLine(line, keys);
    if (!m) continue;
    if (Object.hasOwn(meta, m[1])) throw Error('Metadato duplicato: ' + m[1]);
    meta[m[1]] = m[2].trim();
  }
  return meta;
}
// Ricerca nell'indice FastSkillRetrieval (CARONTE_SKILL_INDEX, FSR_HOME o <root>/.caronte/.fsr).
// Restituisce [{ name, kind }] oppure null se l'indice manca o non è leggibile.
function fsrHits(query, root, env = process.env) {
  try {
    const { openIndex, search, defaultIndex, displayName } = require('../routing/skill-suggest.cjs');
    const dir = defaultIndex(env, root);
    const db = openIndex(dir);
    if (!db) return null;
    try { return search(db, query).map(h => ({ name: displayName(dir, h.name), kind: h.kind })); } finally { db.close(); }
  } catch { return null; }
}
// Compatibilità: solo i nomi, [] se l'indice manca.
function suggestTools(objective, env = process.env, root) {
  return (fsrHits(objective, root, env) || []).map(h => h.name);
}
// FSR obbligatorio: ECC_QUERY e ECC_TOOLS in INPUT. ECC_TOOLS elenca gli strumenti dell'indice FSR (skill, agent e comandi, ECC compresi);
// se FSR trova strumenti pertinenti almeno uno va incluso, salvo FSR_SKIP: <motivo di almeno 20 caratteri>.
function checkFsr(meta, sections, root, env = process.env) {
  if (!meta.ECC_QUERY) {
    const found = suggestTools(sections.OBIETTIVO, env, root);
    throw Error('Aggiungi in INPUT ECC_QUERY: <3-6 parole chiave in inglese> per la ricerca FSR (le descrizioni degli strumenti sono in inglese) ' +
      'ed ECC_TOOLS: ["nome"] con gli strumenti trovati.' + (found.length ? ` Ricerca sull'OBIETTIVO (poco affidabile): ${JSON.stringify(found)}.` : ''));
  }
  const hits = fsrHits(meta.ECC_QUERY, root, env);
  if (hits === null) {
    const err = Error('Indice FastSkillRetrieval assente o illeggibile: FSR è obbligatorio. Attendi la costruzione avviata a inizio sessione oppure esegui /fsr-init-index, poi ripeti la delega.');
    err.reason = 'fsr_index';
    throw err;
  }
  const names = hits.map(h => h.name);
  if (meta.ECC_TOOLS === undefined) {
    throw Error('Indica in INPUT ECC_TOOLS: ["nome"] con gli strumenti FSR pertinenti' + (names.length ? `: trovati ${JSON.stringify(names)} per «${meta.ECC_QUERY}».` : ', oppure ECC_TOOLS: [] (nessun risultato per la query).'));
  }
  let tools;
  try { tools = JSON.parse(meta.ECC_TOOLS); } catch { tools = null; }
  if (!Array.isArray(tools) || tools.some(t => typeof t !== 'string' || !t.trim())) throw Error('ECC_TOOLS deve essere un array JSON di nomi di strumenti FSR.');
  const skip = (meta.FSR_SKIP || '').trim();
  if (names.length && !tools.some(t => names.includes(t)) && skip.length < 20) {
    const err = Error(`FSR ha trovato strumenti pertinenti per «${meta.ECC_QUERY}»: ${JSON.stringify(names)}. Includine almeno uno in ECC_TOOLS ` +
      'oppure motiva l\'esclusione in INPUT con FSR_SKIP: <motivo di almeno 20 caratteri>.');
    err.reason = 'fsr_tools';
    throw err;
  }
  return hits.filter(h => h.kind === 'agent').map(h => h.name);
}
// architetto-icm crea il run: basta un percorso run.json sotto .icm (il file può non esistere), senza fase.
function checkArchitectRun(meta) {
  const target = String(meta.ICM_RUN || '');
  const parts = target.split('/');
  const valid = parts[0] === '.icm' && parts.length === 3 && parts.at(-1) === 'run.json'
    && !parts.some(p => ['', '.', '..'].includes(p)) && !/[\\\x00-\x1f]/.test(target);
  if (!valid) throw Error(ARCHITECT_PROFILE + ' richiede ICM_RUN: .icm/<run>/run.json (il file può non esistere).');
  if (meta.ICM_STAGE !== undefined) throw Error(ARCHITECT_PROFILE + ' scrive la catena intera: ICM_STAGE non è ammesso.');
}
// CAPABILITY: icm è il solo permesso del profilo e vale solo per lui.
function checkArchitectCapability(architect, { CAPABILITY, REVIEW_ID }) {
  if (architect && (CAPABILITY !== 'icm' || REVIEW_ID !== undefined)) throw Error(ARCHITECT_PROFILE + ' richiede CAPABILITY: icm in VINCOLI, senza REVIEW_ID.');
  if (!architect && CAPABILITY === 'icm') throw Error('CAPABILITY: icm è riservata al profilo ' + ARCHITECT_PROFILE + '.');
}
// Come gate, ma solo in lettura: stessa fase sconosciuta e stesso blocco sulle dipendenze, senza scrivere piano né audit.
function readStage(run, id) {
  const found = run.data.stages.find(s => s.id === id);
  if (!found) throw Error(`Fase ICM sconosciuta: ${id}.`);
  for (const d of found.dependsOn) {
    const result = valid(run, d);
    if (!result.ok) throw Error(`ICM BLOCCATO ${id}: ${d}, ${result.reason}`);
  }
  return found;
}
function stageContext(meta, profile, root, openStage = gated) {
  if (profile === ARCHITECT_PROFILE) {
    checkArchitectRun(meta);
    return { stage: null, run: null };
  }
  if (profile === 'catena-icm') {
    // La catena si esegue per intero: basta il manifest (ICM_STAGE facoltativo, ammesso solo se pronto).
    if (!meta.ICM_RUN) throw Error('catena-icm richiede ICM_RUN: percorso/run.json.');
    const run = loadRun(root, meta.ICM_RUN);
    const opened = meta.ICM_STAGE ? openStage(run, meta.ICM_STAGE) : null;
    return opened?.stage ? { ...opened, run } : { stage: opened, run };
  }
  if (meta.ICM_RUN === undefined && meta.ICM_STAGE === undefined) return { stage: null, run: null };
  if (!meta.ICM_RUN || !meta.ICM_STAGE) throw Error('Specifica sia ICM_RUN sia ICM_STAGE.');
  const run = loadRun(root, meta.ICM_RUN);
  const opened = openStage(run, meta.ICM_STAGE);
  return opened?.stage ? { ...opened, run } : { stage: opened, run };
}
// Una delega leggera può non avere ancora REVIEW_ID: il gate risponde con il messaggio sul piano di consegna.
function loadPlanOrNull(root, reviewId) {
  try { return loadPlan(root, reviewId); } catch { return null; /* il piano mancante è segnalato da authorize o dal gate */ }
}
function checkWriteRequest(constraints, meta, profile) {
  const { CAPABILITY, REVIEW_ID } = constraints;
  if (readingProfiles.has(profile)) throw Error('Destinatario in sola lettura. Usa un worker implementazione.');
  if (CAPABILITY !== 'write' || (!REVIEW_ID && meta.LAVORO_LEGGERO === undefined)) throw Error('Una delega di scrittura richiede CAPABILITY: write e REVIEW_ID: <id>.');
}
function writeContext(constraints, meta, profile, root) {
  const { CAPABILITY, REVIEW_ID } = constraints;
  if (writingProfiles.has(profile) && CAPABILITY !== 'write') throw Error('Il profilo di sviluppo richiede CAPABILITY: write e REVIEW_ID.');
  const write = CAPABILITY === 'write' || REVIEW_ID !== undefined;
  if (!write) return { write, plan: null };
  checkWriteRequest(constraints, meta, profile);
  return { write, plan: loadPlanOrNull(root, REVIEW_ID) };
}
// Il profilo con accesso al web esiste solo in modalità isolata e valida (opt-in): altrimenti la delega è rifiutata.
function checkWebIsolation(profile, root) {
  if (profile !== 'ricerca-web-haiku') return;
  const loaded = require('../routing/isolation-guard.cjs').loadIsolation(root);
  if (!loaded.active) throw Error('ricerca-web-haiku richiede la modalità isolata attiva (caronte isolate enable).');
  if (loaded.error) throw loaded.error;
}
function isKitBrief(prompt) { return typeof prompt === 'string' && prompt.trimStart().startsWith('OBIETTIVO:'); }
// Solo una procedura ECC nativa delega con i propri prompt: avviata da poco nel thread principale (es. /ecc:tdd)
// oppure sotto-delega interna di un agent ECC nativo non gestito da un piano Caronte.
function isNativeCaller(event, managedCaller) { return Boolean(event.agent_id) && !isKitProfile(event.agent_type) && !managedCaller; }
// In coesistenza con ECC completo: true se la delega nativa passa senza brief Caronte.
function skipsBrief(policy, root, event) {
  const { subagent_type: profile, prompt } = event.tool_input || {};
  const kitProfile = isKitProfile(profile);
  const managedCaller = isManagedWorker(root, event);
  if (managedCaller && !kitProfile) throw Error('Usa un profilo Caronte per una sotto-delega gestita dal kit.');
  if (kitProfile || isKitBrief(prompt)) return false;
  return isNativeCaller(event, managedCaller) || Boolean(policyRules.recentNativeFlow(policy, root, event));
}
function checkInputFiles(meta, root) {
  if (meta.INPUT_FILES === undefined) return;
  let files;
  try { files = JSON.parse(meta.INPUT_FILES); } catch { throw Error('INPUT_FILES non è JSON valido: usa un array JSON di percorsi, per esempio INPUT_FILES: ["src/a.js"].'); }
  if (!Array.isArray(files) || files.some(f => typeof f !== 'string')) throw Error('INPUT_FILES deve essere un array JSON di percorsi.');
  for (const f of files) filePath(root, f, true);
}
// Lega le scritture di architetto-icm al run del brief; senza Git la registrazione manca e le scritture restano negate.
function registerArchitect(profile, meta, root) {
  if (profile !== ARCHITECT_PROFILE) return;
  try { registerArchitectRun(root, meta.ICM_RUN); } catch { /* scritture negate dal controllo del worker */ }
}
const REUSE_REF = /^([^\s#,]+)(?:#([A-Za-z_$][\w$.]*))?$/;
const REUSE_NONE = /^nessuno(?::|\s|$)(.*)$/is;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Suggerimento dell'errore R1: la ricerca è solo consigliata, mai avviata dall'hook.
function reuseHint(root) {
  return fs.existsSync(path.join(root, 'tools', 'ptc-local', 'reuse-search.cjs'))
    ? ' Cerca prima con: node tools/ptc-local/reuse-search.cjs "<obiettivo>".'
    : ' Cita un componente del progetto oppure il motivo per cui nessuno va bene.';
}
function parseReuseRef(text) {
  const m = REUSE_REF.exec(text);
  return m ? { file: m[1], symbol: m[2] || null } : null;
}
function reuseRefOrThrow(text) {
  const ref = parseReuseRef(text);
  if (!ref) throw Error(`RIUSO non valido: ${text}. Usa <percorso>#<simbolo>, percorsi relativi separati da virgola.`);
  return ref;
}
function parseReuse(value) {
  const none = REUSE_NONE.exec(value.trim());
  if (none) {
    const motivo = none[1].trim();
    if (motivo.split(/\s+/).filter(Boolean).length < 3) throw Error('RIUSO: nessuno richiede un motivo di almeno 3 parole.');
    return { scelta: 'nessuno', motivo };
  }
  const parts = value.split(',').map((part) => part.trim());
  if (parts.length > 3) throw Error('RIUSO accetta al massimo 3 componenti.');
  return { scelta: 'riuso', refs: parts.map(reuseRefOrThrow) };
}
function insideRoot(root, file) {
  if (path.isAbsolute(file) || path.win32.isAbsolute(file)) return false;
  const norm = path.normalize(file);
  return norm !== '..' && !norm.startsWith('..' + path.sep) && path.resolve(root, norm) !== path.resolve(root);
}
function checkReuseRef(ref, root, readFile = fs.readFileSync) {
  const { file, symbol } = ref;
  if (!insideRoot(root, file)) throw Error(`RIUSO fuori dal progetto: ${file}.`);
  let text;
  try { text = String(readFile(path.join(root, file), 'utf8')); } catch { throw Error(`RIUSO indica un file inesistente: ${file}.`); }
  if (symbol && !new RegExp('(?<![\\w$])' + escapeRegExp(symbol) + '(?![\\w$])').test(text)) throw Error(`RIUSO: simbolo ${symbol} non trovato in ${file}.`);
}
function checkReuse(meta, write, root, readFile = fs.readFileSync) {
  if (!write) return null;
  if (!meta.RIUSO) throw Error('Una delega di scrittura richiede RIUSO: <percorso>#<simbolo> oppure RIUSO: nessuno: <motivo>.' + reuseHint(root));
  const riuso = parseReuse(meta.RIUSO);
  if (riuso.scelta === 'nessuno') return riuso;
  for (const ref of riuso.refs) checkReuseRef(ref, root, readFile);
  return { scelta: 'riuso', componenti: riuso.refs.map((ref) => ref.symbol ? ref.file + '#' + ref.symbol : ref.file) };
}
// Registra la scelta accanto a plan.json; ogni errore è ingoiato, la registrazione non nega mai.
function recordReuse(root, reviewId, riuso) {
  try {
    if (!riuso || !reviewId || path.basename(reviewId) !== reviewId) return;
    const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
    const dir = path.join(gitDir, 'claude-routing-work', reviewId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'reuse.json'), JSON.stringify(riuso));
  } catch { /* la registrazione è accessoria */ }
}
function validate(event, root, env = process.env) {
  if (!['Agent', 'Task'].includes(event.tool_name)) return;
  // Osserva il degrado anche se un controllo del brief nega prima di authorize.
  let availabilityError;
  try { require('../routing/formal/effects.cjs').ensureEffect(root, 'host.apply'); } catch (error) { availabilityError = error; }
  const { subagent_type: profile, prompt } = event.tool_input || {};
  // Routing obbligatorio: la policy deve esistere e ogni delega porta un brief completo.
  const policy = policyRules.load(root, env);
  const coexist = eccFull();
  checkWebIsolation(profile, root);
  if (coexist && skipsBrief(policy, root, event)) return;
  const sections = parseBrief(prompt), meta = inputMetadata(sections.INPUT);
  const constraints = inputMetadata(sections.VINCOLI, ['CAPABILITY', 'REVIEW_ID', 'ROUTING', 'ESCALATION']);
  if (constraints.CAPABILITY === 'write' || constraints.REVIEW_ID !== undefined || writingProfiles.has(profile)) {
    if (availabilityError) throw availabilityError;
  }
  const fsrAgents = checkFsr(meta, sections, root);
  checkInputFiles(meta, root);
  const { stage, run, plan: schedulePlan } = stageContext(meta, profile, root);
  checkArchitectCapability(profile === ARCHITECT_PROFILE, constraints);
  const { write, plan } = writeContext(constraints, meta, profile, root);
  if (profile === 'catena-icm' && write) throw Error('catena-icm è limitata alla coordinazione in sola lettura.');
  const riuso = checkReuse(meta, write, root);
  // Prima di authorize, che registra la delega attiva: classe, specialista, modello, limiti e fase ICM.
  const admission = policyRules.checkRouting(policy, root, event, { constraints, meta, stage, run, plan, schedulePlan, objective: sections.OBIETTIVO, activeRuns: write ? policyRules.activeRuns(root) : [], fsrAgents }, env);
  if (write) attempts.guard(root, plan, meta.PREMESSA);
  let warning;
  if (write) {
    let binding = null;
    if (schedulePlan?.schedule) binding = { run, stage, solution: schedulePlan.schedule, requestedInputs: meta.INPUT_FILES ? JSON.parse(meta.INPUT_FILES) : [], requestedCapabilities: JSON.parse(meta.ECC_TOOLS) };
    warning = authorize(root, constraints.REVIEW_ID, event, admission, binding);
  }
  recordReuse(root, constraints.REVIEW_ID, riuso);
  registerArchitect(profile, meta, root);
  return warning;
}
const NOTICE_HEAD = (agent) => `Caronte: il subagent "${agent}" non è un profilo di Caronte e in modalità normale Caronte non limita le sue scritture né la shell. `;
const NOTICE_TAIL = 'Questo avviso compare una volta per sessione.';
const NOTICE_BY_PLATFORM = {
  linux: 'Per limitarlo installa Sandlock (kernel Linux 6.12 o successivo) e attiva l\'isolamento dei subagent: caronte isolate enable --backend sandlock. Con l\'isolamento attivo i subagent senza piano possono solo leggere e i flussi /ecc: che scrivono si fermano. Il confinamento è attestato solo su alcuni host: docs/Caronte_Dossier_Accettazione_Isolamento.md. ',
  win32: 'Per limitarlo usa Caronte in WSL2 con Sandlock e attiva l\'isolamento dei subagent: caronte isolate enable --backend sandlock. Su Windows il backend mxc non esegue ancora i test delle consegne. Con l\'isolamento attivo i subagent senza piano possono solo leggere e i flussi /ecc: che scrivono si fermano. ',
};
const NOTICE_OTHER = 'Su questo sistema non c\'è un backend di isolamento dei subagent: controlla con attenzione le richieste di permesso di Claude Code. ';
function noticeText(profile, platform = process.platform) {
  const agent = /^[\w:.-]+$/.test(profile) ? profile : 'general-purpose';
  return NOTICE_HEAD(agent) + (NOTICE_BY_PLATFORM[platform] || NOTICE_OTHER) + NOTICE_TAIL;
}
function needsIsolationNotice(event, root, env = process.env) {
  if (!['Agent', 'Task'].includes(event.tool_name) || env.CARONTE_ECC_FULL !== '1' || event.agent_id) return false;
  const { subagent_type: profile = 'general-purpose', prompt } = event.tool_input || {};
  if (isKitProfile(profile) || profile === 'Explore' || /^REVIEW_ID:[ \t]*\S/m.test(prompt)) return false;
  return require('../routing/isolation-guard.cjs').loadIsolation(root, env).active === false;
}
function isolationNotice(event, root, env = process.env, platform = process.platform) {
  try {
    if (!needsIsolationNotice(event, root, env) || policyRules.claimOnce(root, event.session_id, 'isolationNoticeAt') !== true) return null;
    return noticeText((event.tool_input || {}).subagent_type || 'general-purpose', platform);
  } catch { return null; }
}
function denyReason(error) {
  const message = error.message;
  if (error.reason) return error.reason;
  if (/ICM|manifest|dipendenz/i.test(message)) return 'icm_gate';
  if (/REVIEW_ID|piano|baseline|orchestratore|delega scrivibile/i.test(message)) return 'review_plan';
  return 'brief_invalid';
}
// ---- Raccolta dei requisiti mancanti: solo letture, mai scritture né registrazioni ----
const SKIP = Symbol('skip');
const none = () => ({ problems: [], notes: [] });
function attempt(errors, fn) { try { return fn(); } catch (e) { errors.push(e); return SKIP; } }
function structureProblems(prompt) {
  let sections;
  try { sections = scanSections(prompt); } catch { return null; }
  const missing = fields.filter(key => !Object.hasOwn(sections, key));
  const problems = missing.length ? ['Mancano: ' + missing.join(', ') + '.'] : [];
  const empties = fields.filter(key => Object.hasOwn(sections, key)).map(key => emptySection(key, sections[key])).filter(Boolean);
  return { sections, problems: problems.concat(empties) };
}
function collectable(event, root, error) {
  if (!event || !root || !['Agent', 'Task'].includes(event.tool_name)) return false;
  const profile = (event.tool_input || {}).subagent_type;
  if (profile === 'ricerca-web-haiku' || (error && error.reason === 'fsr_index')) return false;
  return !(isManagedWorker(root, event) && !isKitProfile(profile));
}
function inputProblems(c) {
  const { errors, meta, sections, root } = c;
  const fsrAgents = attempt(errors, () => checkFsr(meta, sections, root));
  attempt(errors, () => checkInputFiles(meta, root));
  const sc = attempt(errors, () => stageContext(meta, c.input.subagent_type, root, readStage));
  return { fsrAgents, sc };
}
function vincoliProblems(c) {
  const { errors, meta, root } = c;
  const profile = c.input.subagent_type;
  const constraints = attempt(errors, () => inputMetadata(c.sections.VINCOLI, ['CAPABILITY', 'REVIEW_ID', 'ROUTING', 'ESCALATION']));
  if (constraints === SKIP) return SKIP;
  attempt(errors, () => checkArchitectCapability(profile === ARCHITECT_PROFILE, constraints));
  const wc = attempt(errors, () => writeContext(constraints, meta, profile, root));
  if (wc !== SKIP) attempt(errors, () => checkReuse(meta, wc.write, root));
  return { constraints, wc };
}
function modelInput(x, cls) {
  return { input: x.input, name: x.name, cls, constraints: x.constraints, run: x.run, stage: x.stage };
}
function exceeds(x, cls) {
  try { policyRules.checkModel(x.policy, x.root, modelInput(x, cls), x.env); return false; } catch { return true; }
}
// Tetti superati dal modello attuale, raggruppati per "modello[ con effort E]" nell'ordine della policy.
function ceilingGroups(x) {
  const groups = new Map();
  for (const [cls, rule] of Object.entries(x.policy.classes)) {
    if (!exceeds(x, cls)) continue;
    const key = rule.maxModel + (rule.maxEffort ? ' con effort ' + rule.maxEffort : '');
    groups.set(key, [...(groups.get(key) || []), cls]);
  }
  return [...groups].map(([key, list]) => key + ' per ' + list.join(', '));
}
// Classe mancante o sconosciuta: nota informativa sui tetti superati dal modello attuale.
function classNote(x) {
  const parts = ceilingGroups(x);
  return parts.length ? ['con il modello attuale, per la classe che indichi in ROUTING passa anche model nella chiamata: ' + parts.join('; ') + '.'] : [];
}
// INPUT_FILES assente ma INPUT cita un file fuori da metadati e blocchi di codice: nota solo informativa.
const FILE_TOKEN = /(?:^|[\s"'`(])((?:[\w.:-]+[\\/])*[\w-]+\.[a-z][a-z0-9]{1,4})(?=$|[\s"'`),;:.])/;
const METADATA_LINE = /^[A-Z][A-Z_]+:/;
function freeLines(text) {
  const lines = []; let fence;
  for (const line of text.split('\n')) {
    const mark = line.match(FENCE_LINE);
    if (fence) { if (closesFence(mark, fence)) fence = null; continue; }
    if (mark) fence = mark[1];
    else if (!METADATA_LINE.test(line)) lines.push(line);
  }
  return lines;
}
function citedFile(text) {
  for (const line of freeLines(text)) {
    const m = line.match(FILE_TOKEN);
    if (m) return m[1];
  }
  return null;
}
// Percorso citato reso relativo alla radice, con barre /; null per un assoluto di un altro sistema.
function relativeCandidate(root, file, p = path) {
  if (!p.isAbsolute(file) && path.win32.isAbsolute(file)) return null;
  const rel = p.isAbsolute(file) ? p.relative(root, file) : p.normalize(file);
  return rel.split(p.sep).join('/');
}
// Valore per INPUT_FILES solo se filePath, lo stesso giudice del controllo, lo accetta come file esistente.
function suggestedPath(root, file) {
  const rel = relativeCandidate(root, file);
  try { filePath(root, rel, true); return rel; } catch { return null; }
}
function inputFilesNote(meta, input, root) {
  if (meta === SKIP || meta.INPUT_FILES !== undefined) return [];
  const file = citedFile(input);
  const rel = file === null ? null : suggestedPath(root, file);
  return rel === null ? [] : ['Se indichi i file, usa INPUT_FILES: ' + JSON.stringify([rel]) + ' a inizio riga.'];
}
function classChecks(x, cls, fsrAgents) {
  const { errors, policy, root, env } = x;
  if (fsrAgents !== SKIP) attempt(errors, () => policyRules.checkSpecialist(policy, root, cls, x.name, fsrAgents, env));
  const eff = attempt(errors, () => policyRules.checkModel(policy, root, modelInput(x, cls), env));
  if (eff !== SKIP) attempt(errors, () => policyRules.checkWriteLimits(policy, eff, x.plan));
  return [];
}
function routingProblems(c, inp, vin) {
  if (inp.sc === SKIP || c.meta.ICM_SKIP !== undefined) return [];
  const { stage, run } = inp.sc;
  const plan = vin.wc === SKIP ? null : vin.wc.plan;
  attempt(c.errors, () => policyRules.checkStage(stage, c.input.subagent_type, plan));
  const x = { ...c, stage, run, plan, constraints: vin.constraints, name: c.input.subagent_type || 'general-purpose' };
  const cls = attempt(c.errors, () => policyRules.resolveClass(c.policy, vin.constraints, stage));
  return cls === SKIP ? classNote(x) : classChecks(x, cls, inp.fsrAgents);
}
function gather(c) {
  if (c.meta === SKIP) return [];
  const inp = inputProblems(c);
  const vin = vincoliProblems(c);
  return vin === SKIP ? [] : routingProblems(c, inp, vin);
}
function collectProblems(event, root, env) {
  const policy = policyRules.load(root, env);
  const input = event.tool_input || {};
  const st = structureProblems(input.prompt);
  if (!st) return none();
  if (st.problems.length) return { problems: st.problems, notes: [] };
  const errors = [];
  const meta = attempt(errors, () => inputMetadata(st.sections.INPUT));
  const notes = gather({ event, root, env, policy, input, sections: st.sections, errors, meta });
  if (errors.some(e => e.reason === 'fsr_index')) return none();
  return { problems: errors.map(e => e.message), notes: notes.concat(inputFilesNote(meta, st.sections.INPUT, root)) };
}
// Altri requisiti del brief, oltre al primo errore di validate; non lancia mai, vuoto se la raccolta non parte.
function extraProblems(event, root, env = process.env, error) {
  try { return collectable(event, root, error) ? collectProblems(event, root, env) : none(); } catch { return none(); }
}
function denyText(error, extra) {
  const first = error.message;
  const { problems = [], notes = [] } = extra || {};
  const list = [...new Set(problems)].filter(message => message !== first);
  const parts = [first];
  if (list.length) parts.push('Correggi insieme anche: ' + list.map((message, i) => `${i + 1}) ${message}`).join(' '));
  if (notes.length) parts.push('Nota: ' + [...new Set(notes)].join(' '));
  parts.push(`Brief: ${fields.join(', ')}. Conserva i letterali in blocchi di codice.`);
  return parts.join(' ');
}
function denyOutput(error, extra) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: denyText(error, extra) } };
}
function blockTelemetry(root, event, error, record = toolEvent) {
  try { record(root, event, 'blocked', denyReason(error)); } catch { /* la telemetria non deve impedire il diniego */ }
}
function hookOutput(text, env = process.env) {
  let event, root, warning;
  try {
    event = JSON.parse(text.replace(/^\uFEFF/, ''));
    root = env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
    warning = validate(event, root, env);
  } catch (error) {
    if (event && root) blockTelemetry(root, event, error);
    return denyOutput(error, extraProblems(event, root, env, error));
  }
  const notice = [warning, isolationNotice(event, root, env)].filter(Boolean).join('\n');
  return notice ? { systemMessage: notice } : null;
}
function main() {
  const output = hookOutput(fs.readFileSync(0, 'utf8'));
  if (output) process.stdout.write(JSON.stringify(output));
}
if (require.main === module) main();
module.exports = { readStage, parseBrief, inputMetadata, reuseHint, parseReuseRef, parseReuse, insideRoot, checkReuseRef, checkReuse, recordReuse, stageContext, writeContext, validate, suggestTools, fsrHits, checkFsr, noticeText, needsIsolationNotice, isolationNotice, denyReason, denyOutput, extraProblems, denyText, blockTelemetry, hookOutput, relativeCandidate, suggestedPath };
