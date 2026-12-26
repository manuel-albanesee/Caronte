'use strict';
// Registro delle decisioni: lettura e controllo del formato dei file in docs/decisioni (fase 01).
// Solo lettura, nessuna dipendenza; la ricerca arriva nella fase 02.
const fs = require('node:fs');
const path = require('node:path');
const { queryConcepts } = require('./reuse-search.cjs');

const MAX_FILES = 500;
const MAX_BYTES = 8192;
const MAX_GOAL = 300;
const MAX_DESC = 200;
const FIELDS = ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'validTo', 'supersedes', 'sourceRef'];
const REQUIRED = ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'sourceRef'];
const REQUIRED_SECTIONS = ['Decisione', 'Conseguenze'];
const ID_RE = /^dec-(\d{8})-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+){2,7}\.md$/;
const MOTIVO_RE = /^Motivo \((?:documentato|dedotto|sconosciuto)\)$/;
const FM_LINE = /^([^\s:]+):(.*)$/;
const USO = 'node tools/ptc-local/decision-search.cjs [--json] [--all] [--limit N] [--root DIR] "<argomento>" | --check [--json] [--root DIR]';
const FLAGS = { '--json': 'json', '--all': 'all', '--check': 'check' };

const MSG = {
  name: 'nome non conforme: 3-8 parole minuscole senza accenti separate da trattini',
  digits: 'nome con parola solo numerica: la data sta nel file',
  ext: 'estensione non ammessa: usa .md',
  notFile: 'non è un file normale',
  unreadable: 'file illeggibile',
  big: 'file oltre 8192 byte: registra il riferimento alla fonte, non la conversazione',
  noFm: 'front matter assente: la prima riga deve essere ---',
  openFm: 'front matter non chiuso',
  motivo: 'motivo senza etichetta: usa ## Motivo (documentato), (dedotto) o (sconosciuto)',
  over: 'oltre 500 file: questo e i successivi non sono letti',
  unlistable: 'cartella docs/decisioni non leggibile',
  absentSearch: 'Decisioni: cartella docs/decisioni assente. Nessuna decisione registrata in questo progetto.',
  absentCheck: 'Formato decisioni: cartella docs/decisioni assente, niente da controllare.',
};

class UsageError extends Error {}
class EnvError extends Error {}

const toMap = (f) => (f instanceof Map ? f : new Map(Object.entries(f || {})));
const get = (m, k) => String(m.get(k) || '').trim();
const fieldOf = (d, k) => get(toMap(d.fields), k);
const when = (cond, msg) => (cond ? [msg] : []);

function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const isFence = (line) => line.trimEnd() === '---';

function addLine(res, line) {
  const m = FM_LINE.exec(line);
  if (!line.trim()) return;
  if (!m) res.problems.push(`riga non valida nel front matter: ${line}`);
  else if (res.fields.has(m[1])) res.problems.push(`campo ripetuto: ${m[1]}`);
  else res.fields.set(m[1], m[2].trim());
}

function parseFrontMatter(text) {
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  const res = { fields: new Map(), body: lines.join('\n'), problems: [], ok: false };
  if (!isFence(lines[0])) { res.problems.push(MSG.noFm); return res; }
  const rest = lines.slice(1);
  const end = rest.findIndex(isFence);
  if (end < 0) { res.problems.push(MSG.openFm); return res; }
  res.ok = true;
  res.body = rest.slice(end + 1).join('\n');
  rest.slice(0, end).forEach((l) => addLine(res, l));
  return res;
}

function splitSections(body) {
  const parts = new Map();
  let cur = null;
  for (const line of String(body).replace(/\r\n/g, '\n').split('\n')) {
    const m = /^## (.*)$/.exec(line);
    if (m) { cur = m[1].trim(); if (!parts.has(cur)) parts.set(cur, []); } else if (cur !== null) parts.get(cur).push(line);
  }
  return new Map([...parts].map(([k, v]) => [k, v.join('\n').trim()]));
}

function checkName(file) {
  if (!file.endsWith('.md')) return [MSG.ext];
  if (!NAME_RE.test(file)) return [MSG.name];
  return file.slice(0, -3).split('-').some((w) => /^\d+$/.test(w)) ? [MSG.digits] : [];
}

// Regole sui campi: tabelle di funzioni piccole; un valore vuoto lo segnala solo la regola «campo vuoto».
function isType(v) { return v === 'Decision'; }
function isId(v) { return ID_RE.test(v); }
function isStatus(v) { return v === 'attiva' || v === 'superata'; }
function isRevision(v) { return /^[1-9]\d*$/.test(v); }

const HEAD_ROWS = [
  ['type', isType, 'type deve essere Decision'],
  ['id', isId, 'id non valido: usa dec-AAAAMMGG-parole'],
];
const TAIL_ROWS = [
  ['status', isStatus, 'status deve essere attiva o superata'],
  ['revision', isRevision, 'revision deve essere un intero da 1 in su'],
  ['validFrom', isDate, 'validFrom deve essere una data AAAA-MM-GG valida'],
  ['validTo', isDate, 'validTo deve essere una data AAAA-MM-GG valida'],
];

function formatProblems(m, rows) {
  const out = [];
  for (const [k, ok, msg] of rows) {
    const v = get(m, k);
    if (v && !ok(v)) out.push(msg);
  }
  return out;
}

function ruleUnknown(m) { return [...m.keys()].filter((k) => !FIELDS.includes(k)).map((k) => `campo sconosciuto: ${k}`); }
function ruleMissing(m) { return FIELDS.filter((k) => !m.has(k)).map((k) => `campo mancante: ${k}`); }
function ruleEmpty(m) { return REQUIRED.filter((k) => m.has(k) && !get(m, k)).map((k) => `campo vuoto: ${k}`); }
function ruleHead(m) { return formatProblems(m, HEAD_ROWS); }
function ruleTail(m) { return formatProblems(m, TAIL_ROWS); }

function ruleIdDate(m) {
  const id = ID_RE.exec(get(m, 'id'));
  const from = get(m, 'validFrom');
  return when(id && isDate(from) && id[1] !== from.replaceAll('-', ''), 'id: la data deve coincidere con validFrom');
}

function ruleActiveTo(m) {
  return when(get(m, 'status') === 'attiva' && get(m, 'validTo'), 'attiva con validTo: togli validTo o metti status superata');
}

function ruleSupersededTo(m) {
  return when(get(m, 'status') === 'superata' && !get(m, 'validTo'), 'superata senza validTo');
}

function ruleOrder(m) {
  const [from, to] = [get(m, 'validFrom'), get(m, 'validTo')];
  return when(isDate(from) && isDate(to) && to < from, 'validTo precedente a validFrom');
}

function ruleDescription(m) { return when(get(m, 'description').length > MAX_DESC, 'description oltre 200 caratteri'); }

const KEY_RULES = [ruleUnknown, ruleMissing, ruleEmpty];
const VALUE_RULES = [ruleHead, ruleIdDate, ruleTail, ruleActiveTo, ruleSupersededTo, ruleOrder, ruleDescription];

function checkFields(fields) {
  const m = toMap(fields);
  return [...KEY_RULES, ...VALUE_RULES].flatMap((r) => r(m));
}

function sectionProblem(s, title) {
  if (!s.has(title)) return [`manca la sezione «## ${title}»`];
  return String(s.get(title)).trim() ? [] : [`sezione vuota: «## ${title}»`];
}

function checkSections(sections) {
  const s = toMap(sections);
  const out = REQUIRED_SECTIONS.flatMap((t) => sectionProblem(s, t));
  const motivo = [...s.keys()].find((k) => MOTIVO_RE.test(k));
  return motivo === undefined ? [...out, MSG.motivo] : [...out, ...sectionProblem(s, motivo)];
}

function ruleDuplicate(d, c) {
  const id = fieldOf(d, 'id');
  const other = id && c.all.find((x) => x !== d && fieldOf(x, 'id') === id);
  return other ? [`id duplicato: ${id} anche in ${other.file}`] : [];
}

function ruleSupersedes(d, c) {
  const sup = fieldOf(d, 'supersedes');
  if (!sup) return [];
  const target = c.byId.get(sup);
  if (!target) return [`supersedes punta a un id inesistente: ${sup}`];
  return fieldOf(target, 'status') !== 'superata' ? [`supersedes punta a una decisione non superata: ${sup}`] : [];
}

function ruleOrphan(d, c) {
  const id = fieldOf(d, 'id');
  const orphan = id && fieldOf(d, 'status') === 'superata' && !c.all.some((x) => fieldOf(x, 'supersedes') === id);
  return orphan ? [`superata senza sostituta: nessun file ha supersedes: ${id}`] : [];
}

const LINK_RULES = [ruleDuplicate, ruleSupersedes, ruleOrphan];

function checkLinks(decisions) {
  const byId = new Map();
  for (const d of decisions) {
    const id = fieldOf(d, 'id');
    if (!byId.has(id)) byId.set(id, d);
  }
  const ctx = { all: decisions, byId };
  return decisions.flatMap((d) => LINK_RULES.flatMap((r) => r(d, ctx).map((message) => ({ file: d.file, message }))));
}

function statEntry(full) {
  try {
    const st = fs.lstatSync(full);
    if (st.isDirectory()) return { problem: 'sottocartella non ammessa: ' + path.basename(full) };
    return st.isFile() ? { size: st.size } : { problem: MSG.notFile };
  } catch {
    return { problem: MSG.unreadable };
  }
}

function parseInto(rec, text) {
  const fm = parseFrontMatter(text);
  rec.problems.push(...fm.problems);
  if (!fm.ok) return;
  rec.fields = fm.fields;
  rec.sections = splitSections(fm.body);
  rec.problems.push(...checkFields(rec.fields), ...checkSections(rec.sections));
}

function readContent(full, size, rec) {
  if (size > MAX_BYTES) { rec.problems.push(MSG.big); return; }
  try {
    parseInto(rec, fs.readFileSync(full, 'utf8'));
  } catch {
    rec.problems.push(MSG.unreadable);
  }
}

function readRecord(dir, name) {
  const rec = { file: name, fields: new Map(), sections: new Map(), problems: [] };
  const full = path.join(dir, name);
  const st = statEntry(full);
  if (st.problem) { rec.problems.push(st.problem); return rec; }
  rec.problems.push(...checkName(name));
  if (name.endsWith('.md')) readContent(full, st.size, rec);
  return rec;
}

function listNames(dir) {
  try {
    return fs.readdirSync(dir).filter((n) => n !== 'README.md').sort();
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new EnvError(MSG.unlistable);
  }
}

function loadDecisions(root) {
  const dir = path.join(root, 'docs', 'decisioni');
  const names = listNames(dir);
  if (!names) return { folder: false, decisions: [], problems: [] };
  const decisions = names.slice(0, MAX_FILES).map((n) => readRecord(dir, n));
  const problems = decisions.flatMap((d) => d.problems.map((message) => ({ file: d.file, message })));
  if (names.length > MAX_FILES) problems.push({ file: names[MAX_FILES], message: MSG.over });
  return { folder: true, decisions, problems };
}

function checkAll(root) {
  const loaded = loadDecisions(root);
  const rows = [...loaded.problems, ...checkLinks(loaded.decisions)];
  const files = new Set([...loaded.decisions.map((d) => d.file), ...loaded.problems.map((p) => p.file)]);
  const problems = [...files].flatMap((f) => rows.filter((p) => p.file === f));
  return { folder: loaded.folder, files: loaded.decisions.length, problems };
}

function formatCheck(res) {
  if (res.folder === false) return MSG.absentCheck;
  const lines = res.problems.map((p) => `docs/decisioni/${p.file}: ${p.message}`);
  const k = res.problems.length;
  lines.push(k ? `Formato decisioni: ${res.files} file, ${k} problemi.` : `Formato decisioni: ${res.files} file, nessun problema.`);
  return lines.join('\n');
}

function parseLimit(value) {
  if (!/^[1-5]$/.test(value || '')) throw new UsageError('--limit deve essere un intero da 1 a 5');
  return Number(value);
}

// Applica un'opzione e restituisce l'indice dell'ultimo argomento consumato.
function applyOption(o, argv, i) {
  const arg = argv[i];
  if (Object.hasOwn(FLAGS, arg)) { o[FLAGS[arg]] = true; return i; }
  if (arg === '--limit') { o.limit = parseLimit(argv[i + 1]); return i + 1; }
  if (arg !== '--root') throw new UsageError('opzione sconosciuta: ' + arg);
  if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new UsageError('--root richiede un valore');
  o.root = argv[i + 1];
  return i + 1;
}

function collect(argv, o) {
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') return [...rest, ...argv.slice(i + 1)].join(' ').trim();
    if (argv[i].startsWith('--')) i = applyOption(o, argv, i);
    else rest.push(argv[i]);
  }
  return rest.join(' ').trim();
}

function validate(o) {
  if (o.check) {
    if (o.goal || o.all || o.limit !== null) throw new UsageError('--check non accetta argomento, --all o --limit');
    return;
  }
  if (!o.goal) throw new UsageError('argomento mancante. Uso: ' + USO);
  if (o.goal.length > MAX_GOAL) throw new UsageError('argomento oltre 300 caratteri');
  if (!queryConcepts(o.goal).length) throw new UsageError('argomento senza termini utili');
}

function parseArgs(argv) {
  const o = { goal: '', json: false, all: false, check: false, limit: null, root: null };
  o.goal = collect(argv, o);
  validate(o);
  return o;
}

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function runCheck(a, root) {
  const res = checkAll(root);
  const out = a.json ? JSON.stringify({ version: 1, files: res.files, problems: res.problems }) : formatCheck(res);
  return { out: out + '\n', code: res.problems.length ? 1 : 0 };
}

// Ricerca esclusa (fase 02): risponde solo con cartella assente o nessun risultato.
function runSearch(a, root) {
  const loaded = loadDecisions(root);
  const none = `Decisioni: nessuna decisione pertinente per «${a.goal}» (${loaded.decisions.length} file letti). Se la scelta è nuova, registrala in docs/decisioni/.`;
  return { out: (loaded.folder ? none : MSG.absentSearch) + '\n', code: 1 };
}

// Esegue la richiesta e restituisce testo e codice di uscita, senza scrivere.
function execute(argv, cwd) {
  const a = parseArgs(argv);
  const root = path.resolve(cwd, a.root || '.');
  if (!isDir(root)) throw new EnvError('radice non leggibile: ' + root);
  return a.check ? runCheck(a, root) : runSearch(a, root);
}

function fail(stderr, e) {
  const known = e instanceof UsageError || e instanceof EnvError;
  stderr.write(`decisioni: ${known ? e.message : 'errore interno: ' + e.message}\n`);
  return e instanceof UsageError ? 2 : 3;
}

function main(argv, io = {}) {
  const { stdout = process.stdout, stderr = process.stderr, cwd = process.cwd() } = io;
  try {
    const r = execute(argv, cwd);
    stdout.write(r.out);
    return r.code;
  } catch (e) {
    return fail(stderr, e);
  }
}

module.exports = {
  parseFrontMatter, splitSections, checkName, checkFields, checkSections, checkLinks,
  loadDecisions, checkAll, formatCheck, parseArgs, execute, main,
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr, cwd: process.cwd() });
}
