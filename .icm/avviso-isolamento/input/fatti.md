# Fatti raccolti per la decisione (avviso di isolamento)

## Richiesta dell'utente (26/12/2026)
In modalità normale i profili specializzati di Caronte restano limitati come oggi. Per gli altri subagent (plugin ECC, personali, integrati) nessun nuovo blocco: Caronte INVITA l'utente ad attivare l'isolamento dei subagent. Scartata la sola lettura predefinita.

## Comportamento attuale verificato
- Con CARONTE_ECC_FULL=1 (impostato dall'installer) `enforceWorker` esce senza controlli per un agent non del kit senza piano assegnato: Write/Edit/Bash non limitati da Caronte. Con ECC_FULL diverso da 1 sono negati senza piano. In isolamento tutto è negato salvo lettura e piano.
- `Explore` del kit (.claude/agents/Explore.md, tools di sola lettura) NON è in isKitProfile. Un agent di progetto dell'utente ha pure source `project`.
- `agentInfo` restituisce source project|user|plugin|builtin|unknown, model, effort, description, file; non restituisce `tools`.
- Comando reale: `caronte isolate enable --backend sandlock` (Linux, kernel >= 6.12) o `--backend mxc` (Windows). Su altri sistemi (macOS) nessun backend. Isolamento attestato solo su alcuni host: vedi docs/Caronte_Dossier_Accettazione_Isolamento.md. Attivandolo i flussi /ecc: che scrivono si bloccano: l'avviso non deve promettere troppo.
- Fonte ufficiale hook (code.claude.com/docs/en/hooks): `systemMessage` è mostrato all'utente; alcuni eventi lo scartano o lo mostrano altrove. SubagentStart documenta solo additionalContext e lo stderr finisce nella trascrizione del subagent, quindi non è certo che l'utente lo veda nel thread principale. PreToolUse: exit 0 senza permissionDecision lascia il normale flusso dei permessi; non è documentato esplicitamente il solo systemMessage, ma i campi comuni sono accettati da ogni evento.
- validate-agent-brief.cjs è l'hook PreToolUse su Agent|Task, onFailure block, timeout 20; oggi se tutto va bene non stampa nulla. È già registrato: nessun cambio di settings.
- Stato per sessione: policy.cjs readState/writeState (file session-<hash>.json sotto la cartella Git); null senza Git o senza session_id.
- File distribuiti che cambiano richiedono l'hash precedente in previous-files.json, `sidebarHashes`. Un file nuovo richiede di essere aggiunto all'elenco dell'installer.
- Regole: ub-mode (CRAP<10, mutator e dryer sul codice toccato), test node --test, documenti in italiano semplice (README.md in inglese).

## Domande
1. Evento e punto di codice. 2. Quali agent fanno scattare l'avviso (Explore del kit, agent con piano assegnato, agent che dichiara solo strumenti di lettura, delega senza subagent_type). 3. Frequenza (una volta per sessione, per agent, sempre) e dove salvarla; cosa fare senza stato. 4. Testo esatto dell'avviso, per piattaforma. 5. Comportamento se l'avviso fallisce (non deve mai bloccare la delega) e se l'isolamento è richiesto ma non valido. 6. File da toccare, test mirati, criteri di accettazione. 7. Documenti da aggiornare. 8. Quante fasi ICM.

## Estratti
### .claude/hooks/validate-agent-brief.cjs (155-216)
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
  const files = JSON.parse(meta.INPUT_FILES);
  if (!Array.isArray(files) || files.some(f => typeof f !== 'string')) throw Error('INPUT_FILES deve essere un array JSON di percorsi.');
  for (const f of files) filePath(root, f, true);
}
// Lega le scritture di architetto-icm al run del brief; senza Git la registrazione manca e le scritture restano negate.
function registerArchitect(profile, meta, root) {
  if (profile !== ARCHITECT_PROFILE) return;
  try { registerArchitectRun(root, meta.ICM_RUN); } catch { /* scritture negate dal controllo del worker */ }
}
function validate(event, root, env = process.env) {
  if (!['Agent', 'Task'].includes(event.tool_name)) return;
  const { subagent_type: profile, prompt } = event.tool_input || {};
  // Routing obbligatorio: la policy deve esistere e ogni delega porta un brief completo.
  const policy = policyRules.load(root, env);
  const coexist = eccFull();
  checkWebIsolation(profile, root);
  if (coexist && skipsBrief(policy, root, event)) return;
  const sections = parseBrief(prompt), meta = inputMetadata(sections.INPUT);
  const fsrAgents = checkFsr(meta, sections, root);
  checkInputFiles(meta, root);
  const { stage, run } = stageContext(meta, profile, root);
  const constraints = inputMetadata(sections.VINCOLI, ['CAPABILITY', 'REVIEW_ID', 'ROUTING', 'ESCALATION']);
  checkArchitectCapability(profile === ARCHITECT_PROFILE, constraints);
  const { write, plan } = writeContext(constraints, meta, profile, root);
  // Prima di authorize, che registra la delega attiva: classe, specialista, modello, limiti e fase ICM.
  policyRules.checkRouting(policy, root, event, { constraints, meta, stage, run, plan, objective: sections.OBIETTIVO, activeRuns: write ? policyRules.activeRuns(root) : [], fsrAgents }, env);
  if (write) authorize(root, constraints.REVIEW_ID, event);
  registerArchitect(profile, meta, root);
}
function main() {
  let event, root;
  try {
    event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
    root = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
    validate(event, root);
  } catch (error) {
    if (event && root) {
      const message = error.message;
      const reason = error.reason || (/ICM|manifest|dipendenz/i.test(message) ? 'icm_gate'
        : /REVIEW_ID|piano|baseline|orchestratore|delega scrivibile/i.test(message) ? 'review_plan' : 'brief_invalid');
      try { toolEvent(root, event, 'blocked', reason); } catch { /* la telemetria non deve impedire il diniego */ }
    }
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `${error.message} Brief: ${fields.join(', ')}. Conserva i letterali in blocchi di codice.` } }));
  }
}
if (require.main === module) main();
module.exports = { parseBrief, inputMetadata, stageContext, writeContext, validate, suggestTools, fsrHits, checkFsr };
### delivery.cjs isKitProfile, assignment
const writingProfiles = new Set(['implementazione-haiku', 'implementazione-sonnet', 'ecc-tdd-guide', 'ecc-build-error-resolver', 'ecc-java-build-resolver']);
const readingProfiles = new Set(['ricerca-haiku', 'ricerca-web-haiku', 'decisione-opus', 'ecc-typescript-reviewer', 'ecc-java-reviewer', 'ecc-csharp-reviewer', 'ecc-code-reviewer']);
const eccFull = () => process.env.CARONTE_ECC_FULL === '1';
// Profilo che esegue una catena ICM: sola lettura più i comandi icm.cjs status|gate|check (checkpoint di avanzamento).
const CHAIN_PROFILE = 'catena-icm';
const CHAIN_COMMAND = /^node \.claude\/routing\/icm\.cjs (status|gate|check) [\w@+=:,.\/-]+\.json(?: [\w.-]+)?$/;
// Profilo che scrive la catena ICM (Opus): solo run.json, CONTEXT.md e input sotto .icm, più icm.cjs status|gate.
const ARCHITECT_PROFILE = 'architetto-icm';
const ARCHITECT_COMMAND = /^node \.claude\/routing\/icm\.cjs (status|gate) [\w@+=:,.\/-]+\.json(?: [\w.-]+)?$/;
const isKitProfile = profile => writingProfiles.has(profile) || readingProfiles.has(profile) || profile === CHAIN_PROFILE || profile === ARCHITECT_PROFILE;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    throw error;
  }
}
function assignmentFor(repo, event) {
  const grant = active(repo);
  if (!grant || grant.session !== event.session_id) return null;
  return { grant, spec: load(repo, grant.id) };
}
function matchesAssignment(assignment, event) {
  if (!assignment) return false;
  return assignment.spec.profile === event.agent_type || assignment.grant.agent === event.agent_id;
}
function isManagedWorker(root, event) {
  if (!event.agent_id) return false;
  if (isKitProfile(event.agent_type)) return true;
  return matchesAssignment(assignmentFor(locate(root), event), event);
}
function authorize(root, id, event) {
  const repo = locate(root), spec = load(repo, id);
  if (event.agent_id || !event.session_id) throw Error('Solo la sessione orchestratore può aprire una delega scrivibile.');
### policy.cjs frontmatter, agentInfo, stato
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
function cleanupStates(dir, now = Date.now()) {
  try {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (/^session-[0-9a-f]{16}(?:-tree)?\.json$/.test(name) && now - fs.statSync(p).mtimeMs > 3 * 86400000) fs.rmSync(p, { force: true });
    }
  } catch { /* pulizia facoltativa */ }
}

### usi di readState/writeState
.claude/routing/autopilot.cjs:191:function readState(root, session) {
.claude/routing/autopilot.cjs:197:function writeState(root, session, state) {
.claude/routing/autopilot.cjs:231:  writeState(root, event.session_id, newState(event, cmd, res.fp, now));
.claude/routing/autopilot.cjs:253:    writeState(root, event.session_id, { ...state, status: 'off', reason: why });
.claude/routing/autopilot.cjs:287:  writeState(root, event.session_id, { ...st, status, reason });
.claude/routing/autopilot.cjs:293:  writeState(root, event.session_id, { ...st, status: 'off', reason: "stop dell'utente" });
.claude/routing/autopilot.cjs:310:  return handler(root, event, readState(root, event.session_id));
.claude/routing/autopilot.cjs:339:  writeState(ctx.root, ctx.event.session_id, ctx.st);
.claude/routing/autopilot.cjs:451:  let st = readState(root, event.session_id);
.claude/routing/autopilot.cjs:480:  const st = readState(root, session);
.claude/routing/autopilot.cjs:482:  writeState(root, session, { ...st, status: 'off', reason: 'stop da CLI' });
.claude/routing/autopilot.cjs:497:  tokenUsage, isCodeStage, literalsOf, staticCheck, fingerprint, statePath, readState, writeState, approve,
.claude/routing/policy.cjs:159:function readState(root, session) {
.claude/routing/policy.cjs:166:function writeState({ file, state }) {
.claude/routing/policy.cjs:187:  const s = readState(root, event.session_id);
.claude/routing/policy.cjs:428:  writeState(holder);
.claude/routing/policy.cjs:452:  writeState(holder);
.claude/routing/policy.cjs:467:  const holder = readState(root, event.session_id);
.claude/routing/policy.cjs:473:  writeState(holder);
.claude/routing/policy.cjs:479:  const holder = readState(root, event.session_id);
.claude/routing/policy.cjs:483:  writeState(holder);
.claude/routing/policy.cjs:486:  const holder = readState(root, event.session_id);
.claude/routing/policy.cjs:491:  writeState(holder);
.claude/routing/policy.cjs:645:  coordinatorPre, coordinatorPost, newTurn, classify, routingHint, readState, nativeFlowName, recentNativeFlow, policyError,
### nuovo turno
.claude/routing/policy.cjs-160-  const file = stateFile(root, session);
.claude/routing/policy.cjs-161-  if (!file) return null;
.claude/routing/policy.cjs-162-  let state = {};
.claude/routing/policy.cjs-163-  try { state = readJSON(file); } catch { /* stato nuovo */ }
.claude/routing/policy.cjs:164:  return { file, state: { turn: 0, reads: 0, editLines: 0, editFiles: [], nativeFlowAt: 0, ...state } };
.claude/routing/policy.cjs-165-}
.claude/routing/policy.cjs-166-function writeState({ file, state }) {
.claude/routing/policy.cjs-167-  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
.claude/routing/policy.cjs-168-  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
.claude/routing/policy.cjs-169-  fs.writeFileSync(tmp, JSON.stringify(state) + '\n', { mode: 0o600 });
.claude/routing/policy.cjs-170-  try { fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
--
.claude/routing/policy.cjs-486-  const holder = readState(root, event.session_id);
.claude/routing/policy.cjs-487-  if (!holder) return;
.claude/routing/policy.cjs-488-  cleanupStates(path.dirname(holder.file));
.claude/routing/policy.cjs-489-  const flow = nativeFlowName(policy, event.prompt);
.claude/routing/policy.cjs:490:  holder.state = { ...holder.state, turn: holder.state.turn + 1, reads: 0, ptcSeenAt: Date.now(), editLines: 0, editFiles: [], ...(flow ? { nativeFlowAt: Date.now() } : {}) };
.claude/routing/policy.cjs-491-  writeState(holder);
.claude/routing/policy.cjs-492-}
.claude/routing/policy.cjs-493-
.claude/routing/policy.cjs-494-// ---- Controllo di fine turno: vede anche le scritture fatte da shell (sed -i, node, redirezioni) ----
.claude/routing/policy.cjs-495-// FSR scrive questo database dagli hook della sessione, anche durante un turno di sola lettura.
.claude/routing/policy.cjs-496-function fsrLearningPaths(root, env) {
### isolation-guard loadIsolation: {active:false} | {active:true,error} | {active:true,module}
### installer
isolate-cli.cjs:213:function moduleDigestOf(ctx) { return require('./.claude/routing/isolation-guard.cjs').moduleDigest(path.dirname(realOr(ctx.moduleFile))); }
tests/architect-profile.test.cjs:10:const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
tests/architect-profile.test.cjs:8:const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/chain-profile.test.cjs:7:const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/isolate-cli.test.cjs:367:    const guard = require('../.claude/routing/isolation-guard.cjs');
tests/isolation-candidate.test.cjs:18:const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
tests/isolation-enforce.test.cjs:7:const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
tests/isolation-wiring.test.cjs:19:const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
tests/policy.test.cjs:15:const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/policy.test.cjs:405:    const r = spawnSync(process.execPath, [path.join(kit, '.claude', 'hooks', 'validate-agent-brief.cjs')], { input: JSON.stringify(ev), env, encoding: 'u
tests/policy.test.cjs:476:  const hook = require('../.claude/hooks/validate-agent-brief.cjs');
tests/policy.test.cjs:499:const hook = require('../.claude/hooks/validate-agent-brief.cjs');
tests/ptc-mcp-policy.test.cjs:16:const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
tests/ptc-v3-install.test.cjs:14:const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
tests/routing.test.cjs:123:test('stdin malformato negato con JSON valido',()=>{const p=spawnSync(process.execPath,[path.join(kit,'.claude/hooks/validate-agent-brief.cjs')],{input:'
tests/routing.test.cjs:142:  assert.match(fullEccHook(root, 'validate-agent-brief', task).permissionDecisionReason, /Inizia con OBIETTIVO:/);
tests/routing.test.cjs:143:  assert.match(fullEccHook(root, 'validate-agent-brief', {
tests/routing.test.cjs:146:  assert.match(fullEccHook(root, 'validate-agent-brief', {
tests/routing.test.cjs:150:  assert.equal(fullEccHook(root, 'validate-agent-brief', {
tests/routing.test.cjs:153:  assert.equal(fullEccHook(root, 'validate-agent-brief', {
tests/routing.test.cjs:164:  assert.equal(fullEccHook(root, 'validate-agent-brief', kitTask).permissionDecision, 'deny');
tests/routing.test.cjs:165:  assert.match(fullEccHook(root, 'validate-agent-brief', { ...kitTask, ...native, agent_type: 'ecc-tdd-guide' }).permissionDecisionReason, /OBIETTIVO|pro
tests/routing.test.cjs:179:  const decision = fullEccHook(root, 'validate-agent-brief', {
tests/routing.test.cjs:187:  const sub = fullEccHook(root, 'validate-agent-brief', {
tests/routing.test.cjs:493:test('upgrade kit precedente e deduplica scope hook',t=>{const r=temporary(t);const previous=JSON.parse(fs.readFileSync(path.join(kit,'previous-files.jso
tests/routing.test.cjs:7:const { parseBrief, inputMetadata, validate } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/skill-suggest.test.cjs:55:  const { suggestTools } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/skill-suggest.test.cjs:65:  const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/skill-suggest.test.cjs:81:  const { checkFsr } = require('../.claude/hooks/validate-agent-brief.cjs');
tests/web-rule.test.cjs:12:const validator = path.join(kit, '.claude', 'hooks', 'validate-agent-brief.cjs');
### GUIDA
## Isolamento opzionale (opt-in)

L'isolamento del lavoro delegato non è attivo di default. Lo attivi con `caronte isolate enable --backend sandlock|mxc` e lo disattivi con `caronte isolate disable`; `caronte isolate status` mostra lo stato. `install-project` e `update` non lo attivano mai. Il confinamento reale è attestato solo per MXC ProcessContainer su un host Windows build 26200; Windows Sandbox e il canale Claude reale non sono attestati; Sandlock è attestato solo su un host WSL2 con kernel 6.18 e richiede kernel Linux >= 6.12 (Landlock ABI v6+), altrimenti il probe lo blocca, e il backend simulato `fake` non prova alcun confinamento. Enforcing sui worker: in modalità isolata l'hook PreToolUse applica default-deny ai subagent (senza piano scrivibile niente Bash/PowerShell, scritture MCP o web, e i percorsi di segreti non sono leggibili) e la copia del progetto esclude i segreti. Rete: negata di default; esiste una fase `install` opt-in con rete limitata tramite `caronte isolate enable --net-allow host:porta` (solo Sandlock, con `--ignore-scripts`). L'isolamento resta opt-in, mai di default. Vedi il [dossier di accettazione](docs/Caronte_Dossier_Accettazione_Isolamento.md).
