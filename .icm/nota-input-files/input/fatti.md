# Fatti - nota sul formato di INPUT_FILES (base Git b08f380)

- Prova di manuel, 28/12/2026, Windows, delega a `ecc:python-reviewer` dalla sessione principale. Primo diniego: manca ECC_QUERY (primo errore), manca ROUTING (extra), nota sulle classi. INPUT_FILES non compare, quindi mancava o non era a inizio riga. Secondo diniego: solo «INPUT_FILES non è JSON valido», perché Claude lo ha aggiunto in formato sbagliato.
- Riprodotto: se la riga sbagliata c'è al primo tentativo, viene già elencata. INPUT_FILES è facoltativo (`checkInputFiles` esce se assente): non è un errore e deve restare così.
- Richiesta: quando il brief è negato e INPUT_FILES manca, il testo aggiunge una nota informativa: «Se indichi i file, usa INPUT_FILES: ["prova.py"] a inizio riga». Solo testo: `validate`, ammissioni, dinieghi, primo messaggio, error.reason e telemetria invariati.
- Vincolo: i test esistenti non si indeboliscono. Un'attesa può cambiare solo se il testo cambia per scelta, e va elencata. T1, T4-T9 di tests/brief-errori.test.cjs confrontano per esatto `notes: []` in molti casi con INPUT_FILES assente; T1 vuole assente «Nota:» con il solo ECC_QUERY mancante. Test pronto per il caso reale: `event('ecc:python-reviewer', { INPUT: 'file prova.py', VINCOLI: 'sola lettura' })`.
- Un file distribuito cambiato richiede l'impronta sha256 del file a b08f380 in coda a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]` di previous-files.json (nota: main d05603c ha lo stesso file). Impronta: cafb5205881780344c30601595ca844d521fb114da074155f8b570585b2f080b
- Il verify di .icm/brief-errori/01_codice (run chiuso, storico) confronta con la sua base e non va modificato.
- Test che leggono il testo del diniego: tests/brief-errori, brief-reuse, attempts-hook, architect-profile, routing, isolation-notice, chain-profile, install-distribution (tutti .test.cjs).
- Metodo: worker implementazione-sonnet con TDD; orchestratore fa diff, crapper e mutator light. Niente suite completa in locale.
- Seconda fase: nuova prima sezione di CHANGELOG.md, vecchia intatta.

## Codice attuale (.claude/hooks/validate-agent-brief.cjs)
```js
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
// Classe mancante o sconosciuta: elenca le classi il cui tetto è superato dal modello attuale (solo informativo).
function classNote(x) {
  const over = Object.entries(x.policy.classes).filter(([cls]) => exceeds(x, cls))
    .map(([cls, rule]) => cls + ' (' + rule.maxModel + (rule.maxEffort ? ', effort ' + rule.maxEffort : '') + ')');
  return over.length ? ['con il modello attuale superano il tetto le classi ' + over.join(', ') + ': per queste passa anche model nella chiamata.'] : [];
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
  return { problems: errors.map(e => e.message), notes };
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
```

## Test attuali (tests/brief-errori.test.cjs)
```js

const TAIL = ' Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Conserva i letterali in blocchi di codice.';
const ECC_QUERY_ERROR = 'Aggiungi in INPUT ECC_QUERY: <3-6 parole chiave in inglese> per la ricerca FSR (le descrizioni degli strumenti sono in inglese) ed ECC_TOOLS: ["nome"] con gli strumenti trovati.';
const INPUT_FILES_ERROR = 'INPUT_FILES non è JSON valido: usa un array JSON di percorsi, per esempio INPUT_FILES: ["src/a.js"].';
const ROUTING_ERROR = 'Indica in VINCOLI ROUTING: <classe> (decisione, build, regressione, revisione, sviluppo, meccanica, ricerca, catena, catena-architettura). Qualsiasi agent installato è ammesso entro il tetto di modello della classe.';
const RIUSO_ERROR = 'Una delega di scrittura richiede RIUSO: <percorso>#<simbolo> oppure RIUSO: nessuno: <motivo>. Cita un componente del progetto oppure il motivo per cui nessuno va bene.';
const NOTE_ALL = 'con il modello attuale superano il tetto le classi build (sonnet), regressione (sonnet), revisione (sonnet), sviluppo (sonnet), meccanica (sonnet, effort low), ricerca (haiku, effort low), catena (haiku, effort low): per queste passa anche model nella chiamata.';
const MODEL_ERROR_REVIEW = 'ecc:python-reviewer: modello opus (modello ereditato dalla sessione) oltre il tetto sonnet della classe revisione. Passa nella chiamata model: sonnet, oppure aggiungi in VINCOLI ESCALATION: <tentativo precedente e nuova evidenza>. In una fase ICM una ricevuta check fallita vale come motivazione.';
const FSR = 'ECC_QUERY: zzqq wwvv\nECC_TOOLS: []';
const STAGE_META = 'ICM_RUN: .icm/task/run.json\nICM_STAGE: a\n' + FSR;

}
function deny(root, ev, env = process.env) {
  const out = hookOutput(JSON.stringify(ev), { ...env, CLAUDE_PROJECT_DIR: root });
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  return out.hookSpecificOutput.permissionDecisionReason;
}
const MANUEL = { INPUT: 'INPUT_FILES: prova.py', VINCOLI: 'sola lettura, nessuna modifica' };
const GOOD = { INPUT: 'ECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nINPUT_FILES: ["prova.py"]', VINCOLI: 'sola lettura\nROUTING: revisione' };

test('T1 un solo errore: testo identico a quello di oggi', (t) => {
  const root = repo(t);
  const ev = event('ricerca-haiku', { INPUT: 'nessuno', VINCOLI: 'sola lettura\nROUTING: ricerca' });
  assert.throws(() => validate(ev, root), (e) => e.message.startsWith(ECC_QUERY_ERROR));
  const text = deny(root, ev);
  assert.equal(text.endsWith(TAIL), true);
  assert.equal(text.includes('Correggi insieme'), false);
  assert.equal(text.includes('Nota:'), false);
  assert.equal(text, denyText({ message: text.slice(0, -TAIL.length) }, { problems: [], notes: [] }));
});

test('T2 caso reale: ECC_QUERY, INPUT_FILES non JSON, ROUTING e modello ereditato in un solo diniego', (t) => {
  const root = repo(t);
  const text = deny(root, event('ecc:python-reviewer', MANUEL));
  assert.equal(text, ECC_QUERY_ERROR + ' Correggi insieme anche: 1) ' + INPUT_FILES_ERROR + ' 2) ' + ROUTING_ERROR + ' Nota: ' + NOTE_ALL + TAIL);
  assert.equal(text.includes('Unexpected token'), false);
});

test('T3 dopo una sola correzione la delega passa; con la classe senza model resta solo l errore del modello', (t) => {
  const root = repo(t);
  assert.doesNotThrow(() => validate(event('ecc:python-reviewer', GOOD, { model: 'sonnet' }), root));
  assert.equal(deny(root, event('ecc:python-reviewer', GOOD)), MODEL_ERROR_REVIEW + TAIL);
});

test('T4 classe mancante: nota solo se un tetto è superato, con effort nella forma (haiku, effort low)', (t) => {
  const root = repo(t);
  const x = (ev) => extraProblems(ev, root, process.env, Error('x'));
  const manuel = [ECC_QUERY_ERROR, INPUT_FILES_ERROR, ROUTING_ERROR];
  assert.deepEqual(x(event('ricerca-haiku', MANUEL)), { problems: manuel, notes: [] });
  assert.deepEqual(x(event('ecc:python-reviewer', MANUEL)), { problems: manuel, notes: [NOTE_ALL] });
  assert.equal(NOTE_ALL.includes('ricerca (haiku, effort low)'), true);
  const unknown = x(event('ecc:python-reviewer', { INPUT: GOOD.INPUT, VINCOLI: 'sola lettura\nROUTING: inesistente' }));
  assert.deepEqual(unknown, { problems: ['Classe di routing sconosciuta: inesistente. Classi: decisione, build, regressione, revisione, sviluppo, meccanica, ricerca, catena, catena-architettura.'], notes: [NOTE_ALL] });
});

test('T5 sezioni finali mancanti, sezioni vuote o segnaposto, struttura illeggibile', (t) => {
  const root = repo(t);
  const x = (ev) => extraProblems(ev, root, process.env, Error('x'));
  const missing = deny(root, event('ricerca-haiku', 'OBIETTIVO: leggi\nINPUT: nessuno\nFATTI: uno'));
  assert.equal(missing, 'Mancano campi obbligatori. Correggi insieme anche: 1) Mancano: VINCOLI, USCITA, VERIFICA.' + TAIL);
  const empties = event('ricerca-haiku', { OBIETTIVO: 'TODO', USCITA: 'nessuno', VERIFICA: '' });
  assert.deepEqual(x(empties), { problems: ['Completa OBIETTIVO con informazioni concrete.', 'Completa USCITA con informazioni concrete.', 'Completa VERIFICA con informazioni concrete.'], notes: [] });
  assert.deepEqual(x(event('ricerca-haiku', { FATTI: 'nessuno', INPUT: 'nessuno', VINCOLI: 'nessuno', USCITA: 'esito' })).problems, ['Aggiungi in INPUT ECC_QUERY: <3-6 parole chiave in inglese> per la ricerca FSR (le descrizioni degli strumenti sono in inglese) ed ECC_TOOLS: ["nome"] con gli strumenti trovati.', ROUTING_ERROR]);
  const unreadable = { problems: [], notes: [] };
  assert.deepEqual(x(event('ricerca-haiku', 'nessun brief')), unreadable);
  assert.deepEqual(x(event('ricerca-haiku', 'prima\nOBIETTIVO: a')), unreadable);
  assert.deepEqual(x(event('ricerca-haiku', 'OBIETTIVO: a\nFATTI: f')), unreadable);
  const nullPrompt = event('ricerca-haiku', 'x');
  nullPrompt.tool_input.prompt = null;
  assert.deepEqual(x(nullPrompt), unreadable);
  assert.equal(deny(root, nullPrompt), 'Il prompt deve essere testo.' + TAIL);
});

function fenced(input, verifica) { return 'OBIETTIVO: a\nINPUT:\n' + input + '\nFATTI: f\nVINCOLI: v\nUSCITA: u\nVERIFICA: ' + verifica; }
test('T5b blocchi di codice con marcatori ``` e ~~~, chiusura più corta, blocco non chiuso', (t) => {
  const root = repo(t);
  const x = (input, verifica = 'k') => extraProblems(event('ricerca-haiku', fenced(input, verifica)), root, process.env, Error('x'));
  const base = { problems: [ECC_QUERY_ERROR, ROUTING_ERROR], notes: [] };
  assert.deepEqual(x('```\nECC_QUERY: x\n```'), base);
  assert.deepEqual(x('~~~\nECC_QUERY: x\n~~~'), base);
  // una chiusura più corta non chiude: FATTI resta dentro il blocco e il resto del brief è letto dopo la chiusura vera
  assert.deepEqual(x('````\nx\n```\nFATTI: y\n````'), base);
  assert.deepEqual(x('~~~~\nx\n~~~\nFATTI: y\n~~~~'), base);
  assert.deepEqual(x('```js\nx\n``` js\n```'), base);
  assert.deepEqual(x('~~~~\nx\n~~~', 'k\n~~~~'), { problems: ['Mancano: FATTI, VINCOLI, USCITA, VERIFICA.'], notes: [] });
  assert.deepEqual(x('```\nx'), { problems: [], notes: [] });
  assert.deepEqual(x('~~~\nx\n```'), { problems: [], notes: [] });
  // recinzione indentata (fino a 3 spazi) in apertura e in chiusura
  assert.deepEqual(x('  ```\nECC_QUERY: x\n```'), base);
  assert.deepEqual(x('```\nECC_QUERY: x\n  ```'), base);
  // «  ```» (3 con gli spazi 5) non chiude un blocco di 4; FATTI resta dentro finché «````» chiude
  assert.deepEqual(x('````\n  ```\nFATTI: y\n````'), base);
});

test('T6 metadato duplicato in INPUT: un solo problema e nessuna nota; in VINCOLI restano i problemi di INPUT', (t) => {
  const root = repo(t);
  const x = (ev) => extraProblems(ev, root, process.env, Error('x'));
  const inInput = event('ricerca-haiku', { INPUT: 'ECC_QUERY: a b\nECC_QUERY: c d\nECC_TOOLS: []', VINCOLI: 'sola lettura\nROUTING: ricerca\nROUTING: build' });
  assert.deepEqual(x(inInput), { problems: ['Metadato duplicato: ECC_QUERY'], notes: [] });
  assert.equal(deny(root, inInput), 'Metadato duplicato: ECC_QUERY' + TAIL);
  const inVincoli = event('ricerca-haiku', { INPUT: 'ECC_QUERY: a b', VINCOLI: 'sola lettura\nROUTING: ricerca\nROUTING: build' });
  assert.deepEqual(x(inVincoli), { problems: ['Indica in INPUT ECC_TOOLS: ["nome"] con gli strumenti FSR pertinenti, oppure ECC_TOOLS: [] (nessun risultato per la query).', 'Metadato duplicato: ROUTING'], notes: [] });
  assert.deepEqual(x(event('ricerca-haiku', { INPUT: GOOD.INPUT + '\nECC_TOOLS: []', VINCOLI: 'sola lettura\nROUTING: ricerca\nROUTING: build' })), { problems: ['Metadato duplicato: ECC_TOOLS'], notes: [] });
});

test('T6b ICM_RUN o ICM_STAGE da soli, INPUT_FILES non valido o assente, fase sconosciuta e ICM_SKIP senza ROUTING', (t) => {
  const root = repo(t);
  const x = (input, vincoli = 'sola lettura\nROUTING: ricerca') => extraProblems(event('ricerca-haiku', { INPUT: input, VINCOLI: vincoli }), root, process.env, Error('x'));
  const both = { problems: ['Specifica sia ICM_RUN sia ICM_STAGE.'], notes: [] };
  assert.deepEqual(x(FSR + '\nICM_RUN: .icm/task/run.json'), both);
  assert.deepEqual(x(FSR + '\nICM_STAGE: a'), both);
  assert.deepEqual(x(FSR + '\nINPUT_FILES: {}'), { problems: ['INPUT_FILES deve essere un array JSON di percorsi.'], notes: [] });
  assert.deepEqual(x(FSR + '\nINPUT_FILES: [1]'), { problems: ['INPUT_FILES deve essere un array JSON di percorsi.'], notes: [] });
  assert.deepEqual(x(FSR + '\nINPUT_FILES: ["assente.txt"]'), { problems: ['File necessario assente: assente.txt'], notes: [] });
  assert.deepEqual(x(FSR + '\nICM_RUN: .icm/task/run.json\nICM_STAGE: zz', 'sola lettura'), { problems: ['Fase ICM sconosciuta: zz.'], notes: [] });
  assert.deepEqual(x(FSR + '\nICM_SKIP: motivo valido', 'sola lettura'), { problems: [], notes: [] });
});

test('T6c hookOutput: successo con radice da cwd o da CLAUDE_PROJECT_DIR, profilo di sola lettura, avviso di isolamento, testo non JSON', (t) => {
  const root = repo(t);
  const clean = { ...process.env };
  delete clean.CLAUDE_PROJECT_DIR;
  const withFiles = { INPUT: 'ECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nINPUT_FILES: ["prova.py"]', VINCOLI: 'sola lettura\nROUTING: ricerca' };
  const ev = { ...event('ricerca-haiku', withFiles), cwd: root };
  assert.equal(hookOutput(JSON.stringify(ev), clean), null);
  const empty = tempDir(t);
  assert.equal(hookOutput(JSON.stringify({ ...ev, cwd: empty }), { ...clean, CLAUDE_PROJECT_DIR: root }), null);
  const ecc = { ...event('ecc:python-reviewer', GOOD, { model: 'sonnet' }), cwd: root };
  const out = hookOutput(JSON.stringify(ecc), { ...clean, CARONTE_ECC_FULL: '1' });
  assert.deepEqual(Object.keys(out), ['systemMessage']);
  assert.match(out.systemMessage, /^Caronte: il subagent "ecc:python-reviewer"/);
  const bad = hookOutput('{', clean);
  assert.equal(bad.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(bad.hookSpecificOutput.permissionDecisionReason.includes('Correggi insieme anche'), false);
});

test('T7 nessuna raccolta: evento, radice, strumento, profilo web, worker gestito, indice FSR, policy, eccezioni', (t) => {
  const root = repo(t);
  const empty = { problems: [], notes: [] };
  const ev = event('ecc:python-reviewer', MANUEL);
  const err = Error('x');
  assert.deepEqual(extraProblems(undefined, root, process.env, err), empty);
  assert.deepEqual(extraProblems(ev, undefined, process.env, err), empty);
  assert.deepEqual(extraProblems({ ...ev, tool_name: 'Bash' }, root, process.env, err), empty);
  assert.deepEqual(extraProblems({ tool_name: 'Agent', tool_input: undefined }, root, process.env, err), empty);
  assert.deepEqual(extraProblems(event('ricerca-web-haiku', MANUEL), root, process.env, err), empty);
  // Worker gestito (profilo del kit in agent_type) con una sotto-delega verso un profilo non del kit.
  assert.deepEqual(extraProblems({ ...ev, agent_id: 'w1', agent_type: 'implementazione-sonnet' }, root, process.env, err), empty);
  const fsr = Object.assign(Error('indice'), { reason: 'fsr_index' });
  assert.deepEqual(extraProblems(ev, root, process.env, fsr), empty);
  assert.deepEqual(extraProblems(ev, root, process.env), extraProblems(ev, root, process.env, undefined));
  // Indice FSR illeggibile: l errore raccolto ha reason fsr_index e il diniego resta quello di oggi.
  const savedIndex = process.env.CARONTE_SKILL_INDEX;
  process.env.CARONTE_SKILL_INDEX = path.join(root, 'assente');
  try {
    assert.deepEqual(extraProblems(event('ecc:python-reviewer', { INPUT: 'ECC_QUERY: zzqq wwvv' }), root, process.env, err), empty);
  } finally {
    process.env.CARONTE_SKILL_INDEX = savedIndex;
  }
  const noRoot = Object.defineProperty({ tool_name: 'Agent' }, 'tool_input', { get() { throw Error('boom'); } });
  assert.deepEqual(extraProblems(noRoot, root, process.env, err), empty);
  fs.rmSync(path.join(root, '.claude', 'routing', 'policy.json'));
  assert.deepEqual(extraProblems(ev, root, process.env, err), empty);
});

// Elenco ricorsivo di tutti i file dell'albero (.icm e .git compresi, escluso .git/index) con il loro contenuto.
function tree(root, dir = root, out = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (rel === '.git/index') continue;
    if (entry.isDirectory()) { out[rel + '/'] = ''; tree(root, full, out); } else out[rel] = fs.readFileSync(full, 'latin1');
  }
  return out;
}
function delegateLike(root, over = {}) {
  return event('ecc-tdd-guide', { INPUT: STAGE_META, VINCOLI: 'modifica src.js\nROUTING: regressione\nCAPABILITY: write\nREVIEW_ID: inesistente', ...over });
}

test('T8 la raccolta non scrive: l albero intero, .icm e .git compresi, è identico prima e dopo', (t) => {
  const root = repo(t);
  const run = delegateLike(root);
  const before = tree(root);
  const extra = extraProblems(run, root, process.env, Error('x'));
  assert.deepEqual(tree(root), before);
  assert.deepEqual(extra, { problems: [RIUSO_ERROR], notes: [] });
  assert.equal(Object.keys(before).some(k => k.startsWith('.git/claude-routing-work')), false);
});

test('T9 scrittura senza RIUSO con altri errori, fase di un altro profilo, ICM_SKIP, specialista obbligatorio, limiti di scrittura', (t) => {
  const root = repo(t);
  const x = (ev) => extraProblems(ev, root, process.env, Error('x'));
  assert.deepEqual(x(delegateLike(root)), { problems: [RIUSO_ERROR], notes: [] });
  assert.deepEqual(x(delegateLike(root, { INPUT: 'ICM_SKIP: motivo valido\n' + FSR })), { problems: [RIUSO_ERROR], notes: [] });
  const other = event('implementazione-sonnet', { INPUT: STAGE_META, VINCOLI: 'modifica src.js\nROUTING: sviluppo\nCAPABILITY: write' });
  assert.deepEqual(x(other), { problems: ['Una delega di scrittura richiede CAPABILITY: write e REVIEW_ID: <id>.'], notes: [] });
  const generic = x(event('general-purpose', { INPUT: FSR, VINCOLI: 'sola lettura\nROUTING: ricerca' }));
  assert.deepEqual(generic, { problems: [
    'general-purpose è un agent generico: per la classe ricerca usa uno specialista installato (ricerca-haiku, Explore, ricerca-web-haiku). Gli agent generici sono ammessi solo quando nessuno specialista copre la classe.',
    'general-purpose: modello opus (modello ereditato dalla sessione) oltre il tetto haiku della classe ricerca. Passa nella chiamata model: haiku ed effort: low, oppure aggiungi in VINCOLI ESCALATION: <tentativo precedente e nuova evidenza>. In una fase ICM una ricevuta check fallita vale come motivazione.',
  ], notes: [] });
  const effort = x(event('ecc:python-reviewer', { INPUT: GOOD.INPUT, VINCOLI: 'sola lettura\nROUTING: meccanica' }));
  assert.deepEqual(effort, { problems: ['ecc:python-reviewer: modello opus (modello ereditato dalla sessione) oltre il tetto sonnet della classe meccanica. Passa nella chiamata model: sonnet ed effort: low, oppure aggiungi in VINCOLI ESCALATION: <tentativo precedente e nuova evidenza>. In una fase ICM una ricevuta check fallita vale come motivazione.'], notes: [] });
  assert.deepEqual(x(event('ricerca-haiku', { INPUT: FSR + '\nECC_TOOLS: [1]', VINCOLI: 'sola lettura' })), { problems: ['Metadato duplicato: ECC_TOOLS'], notes: [] });
});

test('T11 readStage: fase sconosciuta, dipendenza non valida, fase pronta', (t) => {
  const root = repo(t);
  write(root, '.icm/dep/run.json', JSON.stringify({ version: 1, runId: 'dep', stages: [
    { id: 'a', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['src.js'], dependsOn: [], verify: { command: process.execPath, args: ['-e', '0'] } },
    { id: 'b', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['src.js'], dependsOn: ['a'], verify: { command: process.execPath, args: ['-e', '0'] } },
  ] }));
  const run = loadRun(root, '.icm/dep/run.json');
  assert.throws(() => readStage(run, 'zz'), { message: 'Fase ICM sconosciuta: zz.' });
  assert.throws(() => readStage(run, 'b'), { message: 'ICM BLOCCATO b: a, mai verificata' });
  assert.equal(readStage(run, 'a'), run.data.stages[0]);
});

test('T12 catena-icm, architetto, limiti di file haiku e specialista saltato se FSR fallisce', (t) => {
  const root = repo(t);
  const x = (ev) => extraProblems(ev, root, process.env, Error('x'));
  const chain = (input) => event('catena-icm', { INPUT: FSR + input, VINCOLI: 'sola lettura\nROUTING: catena' });
  assert.deepEqual(x(chain('\nICM_RUN: .icm/task/run.json\nICM_STAGE: zz')), { problems: ['Fase ICM sconosciuta: zz.'], notes: [] });
  assert.deepEqual(x(chain('')), { problems: ['catena-icm richiede ICM_RUN: percorso/run.json.'], notes: [] });
  assert.deepEqual(x(chain('\nICM_RUN: .icm/task/run.json\nICM_STAGE: a')), { problems: [], notes: [] });
  const arch = event('architetto-icm', { INPUT: FSR + '\nICM_RUN: .icm/x/run.json', VINCOLI: 'scrivi\nROUTING: catena-architettura\nCAPABILITY: write' });
  assert.deepEqual(x(arch), { problems: ['architetto-icm richiede CAPABILITY: icm in VINCOLI, senza REVIEW_ID.', 'Una delega di scrittura richiede CAPABILITY: write e REVIEW_ID: <id>.'], notes: [] });
  const PLAN_ID = '00000000-0000-4000-8000-000000000001';
  write(root, '.icm/task/run.json', JSON.stringify({ version: 1, runId: 'test-e', stages: [
    { id: 'a', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['a.js', 'b.js', 'c.js'], dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
  write(root, '.git/claude-routing-work/' + PLAN_ID + '/plan.json', JSON.stringify({ files: ['a.js', 'b.js', 'c.js'], tests: ['t.js'] }));
  const many = event('implementazione-haiku', { INPUT: STAGE_META + '\nRIUSO: nessuno: nessuna funzione nuova', VINCOLI: 'modifica\nROUTING: meccanica\nCAPABILITY: write\nREVIEW_ID: ' + PLAN_ID });
  assert.deepEqual(x(many), { problems: ['Un worker haiku accetta al massimo 2 file per piano (3 dichiarati): usa un agent Sonnet o dividi il lavoro in fasi.'], notes: [] });
  // Senza ECC_QUERY checkFsr fallisce: lo specialista obbligatorio non è controllato, resta l errore del modello.
  const noFsr = x(event('general-purpose', { INPUT: 'nessuno', VINCOLI: 'sola lettura\nROUTING: ricerca' }));
  assert.deepEqual(noFsr.problems.map(p => p.split(':')[0]), ['Aggiungi in INPUT ECC_QUERY', 'general-purpose']);
  assert.equal(noFsr.problems[1].startsWith('general-purpose: modello opus'), true);
});

test('T10 denyText e denyOutput: zero, uno e due extra, sola nota, deduplica', () => {
  const e = Error('primo');
  assert.equal(denyText(e), 'primo' + TAIL);
  assert.equal(denyText(e, {}), 'primo' + TAIL);
  assert.equal(denyText(e, { problems: [], notes: [] }), 'primo' + TAIL);
  assert.equal(denyText(e, { problems: ['A'], notes: [] }), 'primo Correggi insieme anche: 1) A' + TAIL);
  assert.equal(denyText(e, { problems: ['A', 'B'], notes: ['N'] }), 'primo Correggi insieme anche: 1) A 2) B Nota: N' + TAIL);
  assert.equal(denyText(e, { problems: [], notes: ['N'] }), 'primo Nota: N' + TAIL);
  assert.equal(denyText(e, { problems: ['primo', 'A', 'A'], notes: ['N', 'N'] }), 'primo Correggi insieme anche: 1) A Nota: N' + TAIL);
  assert.deepEqual(denyOutput(e), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'primo' + TAIL } });
  assert.equal(denyOutput(e, { problems: ['A'], notes: [] }).hookSpecificOutput.permissionDecisionReason, 'primo Correggi insieme anche: 1) A' + TAIL);
});
```
