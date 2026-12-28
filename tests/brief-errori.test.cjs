'use strict';
// Diniego del validatore con tutti i requisiti mancanti in un solo messaggio (run brief-errori).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeIndex } = require('./helpers/fsr-index.cjs');
const { validate, hookOutput, extraProblems, denyText, denyOutput, readStage, relativeCandidate, suggestedPath } = require('../.claude/hooks/validate-agent-brief.cjs');
const { tempDir } = require('./helpers/formal-lab.cjs');
const { loadRun } = require('../.claude/routing/icm.cjs');

const kit = path.resolve(__dirname, '..');
const ENV = ['CARONTE_ECC_FULL', 'CARONTE_DELEGATION', 'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CONFIG_DIR', 'CARONTE_SKILL_INDEX',
  'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'];
const saved = {};
for (const k of ENV) saved[k] = process.env[k];
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1',
});
const fsrDir = makeIndex();
const cfgDir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'brief-errori-cfg-')));
const pluginDir = path.join(cfgDir, 'plugin-ecc');
fs.mkdirSync(path.join(pluginDir, 'agents'), { recursive: true });
fs.writeFileSync(path.join(pluginDir, 'agents', 'python-reviewer.md'), '---\nname: python-reviewer\ndescription: Python review\ntools: Read\n---\nRevisore.\n');
fs.mkdirSync(path.join(cfgDir, 'plugins'), { recursive: true });
fs.writeFileSync(path.join(cfgDir, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'ecc@ecc': [{ installPath: pluginDir }] } }));
process.env.CARONTE_SKILL_INDEX = fsrDir;
process.env.CLAUDE_CONFIG_DIR = cfgDir;
test.after(() => {
  fs.rmSync(fsrDir, { recursive: true, force: true });
  fs.rmSync(cfgDir, { recursive: true, force: true });
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

const TAIL = ' Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Conserva i letterali in blocchi di codice.';
const ECC_QUERY_ERROR = 'Aggiungi in INPUT ECC_QUERY: <3-6 parole chiave in inglese> per la ricerca FSR (le descrizioni degli strumenti sono in inglese) ed ECC_TOOLS: ["nome"] con gli strumenti trovati.';
const INPUT_FILES_ERROR = 'INPUT_FILES non è JSON valido: usa un array JSON di percorsi, per esempio INPUT_FILES: ["src/a.js"].';
const ROUTING_ERROR = 'Indica in VINCOLI ROUTING: <classe> (decisione, build, regressione, revisione, sviluppo, meccanica, ricerca, catena, catena-architettura). Qualsiasi agent installato è ammesso entro il tetto di modello della classe.';
const RIUSO_ERROR = 'Una delega di scrittura richiede RIUSO: <percorso>#<simbolo> oppure RIUSO: nessuno: <motivo>. Cita un componente del progetto oppure il motivo per cui nessuno va bene.';
const NOTE_ALL = 'con il modello attuale, per la classe che indichi in ROUTING passa anche model nella chiamata: sonnet per build, regressione, revisione, sviluppo; sonnet con effort low per meccanica; haiku con effort low per ricerca, catena.';
const MODEL_ERROR_REVIEW = 'ecc:python-reviewer: modello opus (modello ereditato dalla sessione) oltre il tetto sonnet della classe revisione. Passa nella chiamata model: sonnet, oppure aggiungi in VINCOLI ESCALATION: <tentativo precedente e nuova evidenza>. In una fase ICM una ricevuta check fallita vale come motivazione.';
const FSR = 'ECC_QUERY: zzqq wwvv\nECC_TOOLS: []';
const STAGE_META = 'ICM_RUN: .icm/task/run.json\nICM_STAGE: a\n' + FSR;

function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function git(root, ...args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
function repo(t) {
  const root = tempDir(t);
  git(root, 'init', '-q');
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true, dereference: true });
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  write(root, 'prova.py', 'def somma(a, b):\n    return a + b\n');
  write(root, 'input.txt', 'a');
  write(root, 'contract-a.md', 'A');
  write(root, 'src.js', 'module.exports = 0;\n');
  write(root, '.icm/task/run.json', JSON.stringify({ version: 1, runId: 'test-e', stages: [
    { id: 'a', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['src.js'], dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'base');
  return root;
}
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

test('T4 classe mancante: nota solo se un tetto è superato, raggruppata per modello ed effort', (t) => {
  const root = repo(t);
  const x = (ev) => extraProblems(ev, root, process.env, Error('x'));
  const manuel = [ECC_QUERY_ERROR, INPUT_FILES_ERROR, ROUTING_ERROR];
  assert.deepEqual(x(event('ricerca-haiku', MANUEL)), { problems: manuel, notes: [] });
  assert.deepEqual(x(event('ecc:python-reviewer', MANUEL)), { problems: manuel, notes: [NOTE_ALL] });
  assert.equal(NOTE_ALL.includes('haiku con effort low per ricerca, catena'), true);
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
  for (const f of ['b.js', 'a.js', 'prova.p1', 'prova.pytho', 'src/a.js']) write(root, f, 'x');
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

test('T15 nota da sola con percorso relativo; percorso Windows esterno senza nota', (t) => {
  const root = repo(t);
  for (const f of ['b.js', 'a.js', 'prova.p1', 'prova.pytho', 'src/a.js']) write(root, f, 'x');
  const ev = event('ricerca-haiku', { INPUT: FSR + '\nleggi src/a.js', VINCOLI: 'sola lettura\nROUTING: ricerca' });
  assert.deepEqual(extraProblems(ev, root, process.env, Error('x')), { problems: [], notes: [filesNote('src/a.js')] });
  assert.deepEqual(filesNotes(root, 'leggi C:\\x\\prova.py'), []);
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

test('T17a nessuna nota se il percorso non è valido: inesistente, esterno, fuori radice', (t) => {
  const root = repo(t);
  assert.deepEqual(filesNotes(root, 'leggi nuovo.py'), []);
  assert.deepEqual(filesNotes(root, 'leggi ../prova.py'), []);
  assert.equal(suggestedPath(root, path.join(path.dirname(root), 'prova.py')), null);
});

test('T17b percorso normalizzato accettato; assoluto nativo reso relativo', (t) => {
  const root = repo(t);
  assert.deepEqual(filesNotes(root, 'leggi src/../prova.py'), [FILES_NOTE]);
  assert.equal(suggestedPath(root, path.join(root, 'prova.py')), 'prova.py');
});

test('T17c il valore suggerito dalla nota passa validate', (t) => {
  const root = repo(t);
  const [note] = filesNotes(root, 'leggi src/../prova.py');
  const json = note.slice(note.indexOf('['), note.lastIndexOf(']') + 1);
  const input = 'ECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nINPUT_FILES: ' + json;
  assert.doesNotThrow(() => validate(event('ecc:python-reviewer', { INPUT: input, VINCOLI: 'sola lettura\nROUTING: revisione' }, { model: 'sonnet' }), root));
});

test('T17d relativeCandidate con path di Windows e POSIX', () => {
  const w = path.win32;
  assert.equal(relativeCandidate('C:\\git\\test', 'C:\\git\\TEST\\prova.py', w), 'prova.py');
  assert.equal(relativeCandidate('C:\\git\\test', 'C:/git/test/src/a.js', w), 'src/a.js');
  assert.equal(relativeCandidate('C:\\git\\test', 'C:\\x\\p.py', w), '../../x/p.py');
  assert.equal(relativeCandidate('C:\\git\\test', 'D:\\x\\p.py', w), 'D:/x/p.py');
  assert.equal(relativeCandidate('/r', 'C:\\x\\p.py', path.posix), null);
  assert.equal(relativeCandidate('/r', 'src/../a.js', path.posix), 'a.js');
});
