# Fatti - la nota su INPUT_FILES suggerisce un percorso assoluto (base Git 96ae9bf)

- Prova di manuel, 28/12/2026, Windows, progetto in `C:\git\test`, delega a `ecc:python-reviewer` dalla sessione principale (modello Opus). Due dinieghi.
- Primo: manca ECC_QUERY; extra «1) Indica in VINCOLI ROUTING: <classe> (...)»; nota «con il modello attuale superano il tetto le classi build (sonnet), regressione (sonnet), revisione (sonnet), sviluppo (sonnet), meccanica (sonnet, effort low), ricerca (haiku, effort low), catena (haiku, effort low): per queste passa anche model nella chiamata.»; nota «Se indichi i file, usa INPUT_FILES: ["C:\\git\\TEST\\prova.py"] a inizio riga.».
- Secondo: «Usa percorsi relativi al progetto.» (Claude ha copiato il percorso assoluto dalla nota) ed extra «modello opus oltre il tetto sonnet della classe revisione. Passa nella chiamata model: sonnet, ...».
- DIFETTO 1: `inputFilesNote` ripete il file come è scritto in INPUT. `checkInputFiles` usa `filePath` di icm.cjs, che respinge i percorsi assoluti, quelli esterni al progetto e quelli inesistenti. La nota deve proporre solo un valore che poi passa: percorso relativo alla radice. Nota: la radice è scritta `C:\git\test` e il file `C:\git\TEST\prova.py` (maiuscole diverse; su Windows sono lo stesso percorso, path.win32.relative non distingue le maiuscole). I test girano anche su Linux, dove path.isAbsolute non riconosce `C:\...`: serve path.win32 per i percorsi di Windows.
- T15 di tests/brief-errori.test.cjs oggi si aspetta `["C:\\x\\prova.py"]` per un file fuori dal progetto: questa attesa conferma il difetto e deve cambiare. `filesNotes` usa root = cartella temporanea del test; nei casi di T14 e T15 si citano anche file inesistenti (b.js, src/a.js, prova.p1).
- DIFETTO 2 (da valutare): il limite di modello è già nel primo diniego, ma solo come nota dopo un elenco lungo, e Claude non l'ha seguito. Senza classe non si sa quale tetto vale. Il testo potrebbe dirlo in modo più diretto accanto alla richiesta di ROUTING, per esempio raggruppando per modello: «Passa anche model nella chiamata: sonnet per build, regressione, revisione, sviluppo e meccanica (effort low); haiku per ricerca e catena (effort low)». NOTE_ALL nei test è il testo esatto attuale.
- Solo testo: `validate`, `checkInputFiles`, ammissioni, dinieghi, primo messaggio, error.reason e telemetria invariati. .claude/routing/policy.cjs e icm.cjs non si toccano.
- I test esistenti non si indeboliscono: un'attesa cambia solo se il testo cambia per scelta, ed è elencata.
- Impronta sha256 del file a 96ae9bf, da accodare a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]` di previous-files.json: f98ca30a3d36e074dff81339d2e4090deca603414d6c2c1a61bf659e8ba8030a
- I run chiusi .icm/brief-errori e .icm/nota-input-files sono storici e non si toccano.
- Test che leggono il diniego: tests/brief-errori, brief-reuse, attempts-hook, architect-profile, routing, isolation-notice, chain-profile, install-distribution (.test.cjs).
- Metodo: implementazione-sonnet in TDD; l'orchestratore fa diff, crapper e mutator light. Niente suite completa in locale. Seconda fase: nuova prima sezione di CHANGELOG.md, vecchia intatta.

## Codice attuale (.claude/hooks/validate-agent-brief.cjs, più filePath di icm.cjs)
```js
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
function exceeds(x, cls) {
  try { policyRules.checkModel(x.policy, x.root, modelInput(x, cls), x.env); return false; } catch { return true; }
}
// Classe mancante o sconosciuta: elenca le classi il cui tetto è superato dal modello attuale (solo informativo).
function classNote(x) {
  const over = Object.entries(x.policy.classes).filter(([cls]) => exceeds(x, cls))
    .map(([cls, rule]) => cls + ' (' + rule.maxModel + (rule.maxEffort ? ', effort ' + rule.maxEffort : '') + ')');
  return over.length ? ['con il modello attuale superano il tetto le classi ' + over.join(', ') + ': per queste passa anche model nella chiamata.'] : [];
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
function inputFilesNote(meta, input) {
  if (meta === SKIP || meta.INPUT_FILES !== undefined) return [];
  const file = citedFile(input);
  return file === null ? [] : ['Se indichi i file, usa INPUT_FILES: ' + JSON.stringify([file]) + ' a inizio riga.'];
}
function classChecks(x, cls, fsrAgents) {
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
  return { problems: errors.map(e => e.message), notes: notes.concat(inputFilesNote(meta, st.sections.INPUT)) };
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

const BASE = { OBIETTIVO: 'Revisione Python di prova.py', INPUT: 'nessuno', FATTI: 'il file ha due righe', VINCOLI: 'sola lettura', USCITA: 'esito', VERIFICA: 'letto' };
// Prompt dalle sezioni in ordine; un valore null toglie la sezione.
function prompt(over = {}) {
  const parts = { ...BASE, ...over };
  return Object.entries(parts).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join('\n');
}
function event(profile, over, extra = {}) {
  return { tool_name: 'Agent', session_id: 's1', tool_input: { subagent_type: profile, prompt: typeof over === 'string' ? over : prompt(over), ...extra } };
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
const FILES_NOTE = 'Se indichi i file, usa INPUT_FILES: ["prova.py"] a inizio riga.';
const filesNotes = (root, input, over = {}) => extraProblems(event('ricerca-haiku', { INPUT: input, VINCOLI: 'sola lettura\nROUTING: ricerca', ...over }), root, process.env, Error('x')).notes;
const filesNote = (file) => 'Se indichi i file, usa INPUT_FILES: ' + JSON.stringify([file]) + ' a inizio riga.';

test('T13 caso reale: INPUT cita prova.py senza INPUT_FILES, nota dopo quella sulle classi', (t) => {
  const root = repo(t);
  const ev = event('ecc:python-reviewer', { INPUT: 'file prova.py', VINCOLI: 'sola lettura' });
  assert.throws(() => validate(ev, root), (e) => e.message.startsWith(ECC_QUERY_ERROR));
  assert.equal(deny(root, ev), ECC_QUERY_ERROR + ' Correggi insieme anche: 1) ' + ROUTING_ERROR + ' Nota: ' + NOTE_ALL + ' ' + FILES_NOTE + TAIL);
  assert.deepEqual(extraProblems(ev, root, process.env, Error('x')), { problems: [ECC_QUERY_ERROR, ROUTING_ERROR], notes: [NOTE_ALL, FILES_NOTE] });
});

test('T14 INPUT_FILES non a inizio riga non conta; primo file citato, blocchi chiusi, punteggiatura, estensioni', (t) => {
  const root = repo(t);
  assert.deepEqual(filesNotes(root, 'leggi INPUT_FILES: ["prova.py"]'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'testo\n  INPUT_FILES: prova.py'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'leggi b.js e a.js'), [filesNote('b.js')]);
  assert.deepEqual(filesNotes(root, 'testo\n```\nx.js\n```\nfile prova.py'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'testo\n```js\nx.js\n```\nfile prova.py'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'testo\n~~~\n```\nfoo.js\n~~~\nfile prova.py'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'vedi `prova.py`.'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'vedi (prova.py).'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'vedi "prova.py", poi'), [FILES_NOTE]);
  assert.deepEqual(filesNotes(root, 'file prova.python'), []);
  assert.deepEqual(filesNotes(root, 'file prova.c'), []);
  assert.deepEqual(filesNotes(root, 'file prova.PY'), []);
  assert.deepEqual(filesNotes(root, 'file prova.p1'), [filesNote('prova.p1')]);
  assert.deepEqual(filesNotes(root, 'file prova.pytho'), [filesNote('prova.pytho')]);
});

test('T15 nota da sola con percorso relativo; percorso Windows con esempio JSON valido', (t) => {
  const root = repo(t);
  const ev = event('ricerca-haiku', { INPUT: FSR + '\nleggi src/a.js', VINCOLI: 'sola lettura\nROUTING: ricerca' });
  assert.deepEqual(extraProblems(ev, root, process.env, Error('x')), { problems: [], notes: [filesNote('src/a.js')] });
  const [note] = filesNotes(root, 'leggi C:\\x\\prova.py');
  const json = note.slice(note.indexOf('['), note.lastIndexOf(']') + 1);
  assert.deepEqual(JSON.parse(json), ['C:\\x\\prova.py']);
});

test('T16 nessuna nota: blocchi, metadati, prosa, duplicato, raccolta non partita', (t) => {
  const root = repo(t);
  assert.deepEqual(filesNotes(root, 'testo\n```\nfile prova.py\n```'), []);
  assert.deepEqual(filesNotes(root, 'testo\n~~~\nfile prova.py\n~~~'), []);
  assert.deepEqual(filesNotes(root, 'ECC_QUERY: leggi prova.py\nECC_TOOLS: []'), []);
  assert.deepEqual(filesNotes(root, 'ad es. e.g. versione 1.2'), []);
  assert.deepEqual(filesNotes(root, 'ECC_QUERY: a b\nECC_QUERY: c d\nfile prova.py'), []);
  assert.deepEqual(filesNotes(root, 'file prova.py\nINPUT_FILES: ["prova.py"]'), []);
  const missing = event('ricerca-haiku', 'OBIETTIVO: leggi prova.py\nINPUT: file prova.py\nFATTI: uno');
  assert.deepEqual(extraProblems(missing, root, process.env, Error('x')), { problems: ['Mancano: VINCOLI, USCITA, VERIFICA.'], notes: [] });
  const web = event('ricerca-web-haiku', { INPUT: 'file prova.py', VINCOLI: 'sola lettura\nROUTING: ricerca' });
  assert.deepEqual(extraProblems(web, root, process.env, Error('x')), { problems: [], notes: [] });
  const ev = event('ricerca-haiku', { INPUT: 'file prova.py', VINCOLI: 'sola lettura\nROUTING: ricerca' });
  assert.deepEqual(extraProblems(ev, root, process.env, Object.assign(Error('x'), { reason: 'fsr_index' })), { problems: [], notes: [] });
});
```

## Righe dei test che usano NOTE_ALL
tests/brief-errori.test.cjs:46:const NOTE_ALL = 'con il modello attuale superano il tetto le classi build (sonnet), regressione (sonnet), revisione (sonnet), sviluppo (sonnet), meccanica (sonnet, effort low), ricerca (haiku, effort low), ca
tests/brief-errori.test.cjs:105:  assert.equal(text, ECC_QUERY_ERROR + ' Correggi insieme anche: 1) ' + INPUT_FILES_ERROR + ' 2) ' + ROUTING_ERROR + ' Nota: ' + NOTE_ALL + TAIL);
tests/brief-errori.test.cjs:120:  assert.deepEqual(x(event('ecc:python-reviewer', MANUEL)), { problems: manuel, notes: [NOTE_ALL] });
tests/brief-errori.test.cjs:121:  assert.equal(NOTE_ALL.includes('ricerca (haiku, effort low)'), true);
tests/brief-errori.test.cjs:123:  assert.deepEqual(unknown, { problems: ['Classe di routing sconosciuta: inesistente. Classi: decisione, build, regressione, revisione, sviluppo, meccanica, ricerca, catena, catena-architettura.'], notes: [NO
tests/brief-errori.test.cjs:332:  assert.equal(deny(root, ev), ECC_QUERY_ERROR + ' Correggi insieme anche: 1) ' + ROUTING_ERROR + ' Nota: ' + NOTE_ALL + ' ' + FILES_NOTE + TAIL);
tests/brief-errori.test.cjs:333:  assert.deepEqual(extraProblems(ev, root, process.env, Error('x')), { problems: [ECC_QUERY_ERROR, ROUTING_ERROR], notes: [NOTE_ALL, FILES_NOTE] });
