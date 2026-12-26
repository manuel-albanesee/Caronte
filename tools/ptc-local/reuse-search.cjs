'use strict';
// Ricerca delle funzioni JavaScript da riusare: indice lessicale in memoria, nessuna dipendenza, nessuna scrittura.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const jsDeps = require('./js-deps.cjs');
const { isSupported, extractDeps, countIdent, countTextual, resolveSpec, isRelative } = jsDeps;
const { declarationsOf, commentAbove } = require('./js-symbols.cjs');

// Tetti modificabili solo dai test.
const LIMITS = {
  maxFiles: 5000, maxFileBytes: 262144, maxTotalBytes: 33554432, maxDepth: 16, maxSeen: 20000, maxText: 2048, maxJson: 16384,
};
const MAX_GOAL = 300;
const MAX_CONCEPTS = 12;
const TOP_USAGE = 20;
const EXCLUDED = new Set(['node_modules', '.git', '.icm', 'target', 'dist', 'build', 'coverage', 'vendor', 'fixtures', '.claude-routing-backups', 'caronte-routing', 'claude-routing-work']);
const TEST_DIR = /(^|\/)(tests?|__tests__)\//;
const TEST_NAME = /\.(test|spec)\.[cm]?js$/;
const MINIFIED = /\.(min|bundle)\.[cm]?js$/i;
const USO = 'node tools/ptc-local/reuse-search.cjs [--json] [--root DIR] [--limit N] <obiettivo>';
const HELP = `Uso: ${USO}\n  --json     uscita strutturata\n  --root DIR radice da indicizzare (predefinita: cartella corrente)\n  --limit N  numero di risultati da 1 a 5 (predefinito 5)\n  --         chiude le opzioni\nUscite: 0 risultati, 1 nessun risultato, 2 errore d'uso, 3 errore d'ambiente.\n`;
const FOOT = 'Suggerimento, non vincolo: leggi il codice prima di riusarlo.';
const FIELD_WEIGHTS = [['name', 3], ['comment', 2], ['params', 1], ['path', 1]];

class UsageError extends Error {}
class EnvError extends Error {}

const STOPWORDS = new Set(`il lo la i gli le un una uno di da in con su per tra fra che e o a al allo alla ai agli alle del dello della dei degli delle nel nello nella nei nelle come cosa serve voglio devo anche se non piu
the a an of to for in on with and or is are be that this it from by as at into its if not
funzione funzioni function functions func fn helper metodo method codice code esistente existing usa use usare util utility`.split(/\s+/));

const SUFFIXES = 'azione azioni mente ando endo ing ly are ere ire ato ata ati ate ers es ed er s a e i o'.split(' ');

// Divide un identificatore in parole minuscole; con cifre aggiunge anche il prefisso di lettere.
function splitIdent(name) {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  const out = [];
  for (const raw of spaced.split(/[_$\-\s]+/)) {
    const part = raw.toLowerCase();
    if (!part) continue;
    out.push(part);
    const letters = /^[a-z]+/.exec(part);
    if (/\d/.test(part) && letters) out.push(letters[0]);
  }
  return out;
}

// Toglie al massimo un suffisso, lasciando almeno 3 lettere.
function stem(word) {
  if (word.endsWith('ss')) return word;
  for (const s of SUFFIXES) {
    if (word.endsWith(s) && word.length - s.length >= 3) return word.slice(0, -s.length);
  }
  return word;
}

function wordsOf(text) {
  const plain = String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return plain.split(/[^A-Za-z0-9$_]/).flatMap(splitIdent)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w)).map(stem);
}

const GLOSSARY_TEXT = `leggere leggi legge lettura -> read load
scrivere scrivi scrive scrittura salva salvare -> write save
cartella directory -> dir directory
percorso percorsi -> path
reale -> real realpath
collegamento symlink -> symlink link realpath
radice -> root
impronta hash -> hash sha fingerprint
confronta confronto -> compare diff equal
elenca elenco lista -> list
cerca trova -> find search locate match
rimuovi elimina cancella -> remove delete unlink
copia -> copy
sposta rinomina -> rename move
esegui lancia avvia -> run exec spawn
comando -> command cmd
prova test -> test
verifica controlla valida -> check validate verify
errore -> error fail
atomico atomica atomically -> atomic
sicuro -> secure safe
dentro interno -> inside
ramo -> branch
modifiche differenze -> diff change patch
riga righe -> line
testo -> text
conta -> count
dimensione -> size bytes
limite tetto massimo -> limit max cap
scadenza -> timeout deadline
chiave chiavi -> key
valore -> value
ordina ordinate -> sort sorted
canonico canonica -> canonical
serializza -> serialize stringify canonical
analizza -> parse tokenize
estrai -> extract
dipendenze -> deps dependencies require import
importa -> import require
esporta -> export
modulo -> module
opzioni -> options flags
argomenti -> args
ambiente -> env
memorizza archivio -> cache store
crea -> create make new
stato -> state status
piano -> plan
ricevuta -> receipt
fase -> stage
consegna -> delivery
candidato -> candidate
isolamento -> isolation
installa -> install
registra registro -> log record
messaggio -> message
formatta -> format
tronca taglia -> truncate slice cap
unisci -> merge join
dividi -> split
normalizza -> normalize
ignorato ignorati -> ignore ignored
vietato -> deny denied
voci -> entries
repository repo -> repo repository git
configuration -> config
arguments -> args
parameters -> params`;

function loadGlossary(text) {
  const map = new Map();
  for (const line of text.split('\n')) {
    const [keys, values] = line.split(' -> ');
    for (const key of keys.split(' ')) {
      const k = stem(key);
      map.set(k, [...new Set([...(map.get(k) || []), ...values.split(' ')])]);
    }
  }
  return map;
}
const GLOSSARY = loadGlossary(GLOSSARY_TEXT);

function expand(word) {
  return [word, ...(GLOSSARY.get(word) || []).map(stem)];
}

function queryConcepts(goal) {
  const words = [...new Set(wordsOf(goal))].slice(0, MAX_CONCEPTS);
  return words.map((word) => ({ word, forms: new Set(expand(word)) }));
}

function parseLimit(value) {
  const n = /^\d+$/.test(value || '') ? Number(value) : 0;
  if (n < 1 || n > 5) throw new UsageError('--limit deve essere un intero da 1 a 5');
  return n;
}

// Applica un'opzione e restituisce l'indice dell'ultimo argomento consumato.
function applyOption(o, arg, argv, i) {
  if (arg === '--json') o.json = true;
  else if (arg === '--help') o.help = true;
  else if (arg === '--root') {
    if (argv[i + 1] === undefined) throw new UsageError('--root richiede un valore');
    o.root = argv[i + 1];
    return i + 1;
  } else if (arg === '--limit') {
    o.limit = parseLimit(argv[i + 1]);
    return i + 1;
  } else throw new UsageError('opzione sconosciuta: ' + arg);
  return i;
}

function parseArgs(argv) {
  const o = { goal: '', json: false, help: false, root: null, limit: 5 };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') { rest.push(...argv.slice(i + 1)); break; }
    if (argv[i].startsWith('--')) i = applyOption(o, argv[i], argv, i);
    else rest.push(argv[i]);
  }
  o.goal = rest.join(' ').trim();
  if (o.help) return o;
  if (!o.goal) throw new UsageError('obiettivo mancante. Uso: ' + USO);
  if (o.goal.length > MAX_GOAL) throw new UsageError('obiettivo oltre 300 caratteri');
  return o;
}

function keepFile(rel) {
  if (!isSupported(rel) || MINIFIED.test(rel)) return false;
  return !rel.split('/').some((seg) => EXCLUDED.has(seg));
}

function gitFiles(root) {
  try {
    const out = cp.execFileSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: root, timeout: 10000, maxBuffer: 16777216, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8',
    });
    return out.split('\0').filter(Boolean).map((f) => f.replace(/\\/g, '/'));
  } catch {
    return null;
  }
}

function addFound(st, rel) {
  if (st.files.length >= LIMITS.maxFiles) { st.truncated = true; st.stop = true; return; }
  st.files.push(rel);
}

// Voci della cartella in ordine di nome (con i tetti l'ordine decide quali restano); illeggibile: vuota.
function readEntries(root, rel) {
  try {
    return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch {
    return [];
  }
}

// Conta una voce vista; false oltre il tetto (le voci successive lo superano a loro volta).
function countSeen(st) {
  if (++st.seen <= LIMITS.maxSeen) return true;
  st.truncated = true;
  return false;
}

function visitEntry(root, rel, depth, st, e) {
  const r = rel ? rel + '/' + e.name : e.name;
  if (e.isDirectory() && !EXCLUDED.has(e.name)) walk(root, r, depth + 1, st);
  else if (e.isFile() && keepFile(r)) addFound(st, r);
}

// Visita senza symlink, con tetti di profondita e di voci viste.
function walk(root, rel, depth, st) {
  if (depth > LIMITS.maxDepth) return;
  for (const e of readEntries(root, rel)) {
    if (st.stop || !countSeen(st)) return;
    visitEntry(root, rel, depth, st, e);
  }
}

function listFiles(root) {
  const tracked = gitFiles(root);
  if (tracked) {
    const kept = tracked.filter(keepFile).sort();
    return { files: kept.slice(0, LIMITS.maxFiles), truncated: kept.length > LIMITS.maxFiles, source: 'git' };
  }
  const st = { files: [], seen: 0, truncated: false, stop: false };
  walk(root, '', 0, st);
  return { files: st.files.sort(), truncated: st.truncated, source: 'walk' };
}

// Uguale a inside() di ptc-local.cjs: duplicazione dichiarata, quella non e esportata.
function inside(base, target) {
  const rel = path.relative(base, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

function readSource(root, rel) {
  const full = path.join(root, rel);
  try {
    const st = fs.lstatSync(full);
    if (!st.isFile() || st.size > LIMITS.maxFileBytes) return null;
    if (!inside(fs.realpathSync(root), fs.realpathSync(full))) return null;
    return fs.readFileSync(full, 'utf8');
  } catch {
    return null;
  }
}

function clip(text, max) {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function signatureOf(d) {
  return clip(d.kind === 'class' ? `class ${d.name}` : `${d.name}(${d.params})`, 80);
}

function commentFields(comment) {
  return new Set(wordsOf(comment).flatMap(expand));
}

function makeEntry(rel, d, lines) {
  const comment = commentAbove(lines, d.line);
  const dir = path.posix.basename(path.posix.dirname(rel));
  const base = path.posix.basename(rel).replace(/\.[^.]*$/, '');
  const fields = {
    name: new Set(wordsOf(d.name)), comment: commentFields(comment), params: new Set(wordsOf(d.params)),
    path: new Set(wordsOf(base).concat(rel.includes('/') ? wordsOf(dir) : [])),
  };
  return {
    name: d.name, kind: d.kind, file: rel, line: d.line, endLine: d.endLine, params: d.params, exported: d.exported,
    comment, signature: signatureOf(d), fields,
  };
}

function isTestFile(rel) {
  return TEST_DIR.test(rel) || TEST_NAME.test(rel);
}

// Aggiunge un file all'indice; false se non tokenizzabile.
function indexFile(index, rel, src) {
  try {
    const text = src.replace(/^\uFEFF/, '');
    const tokens = jsDeps.tokenize(text);
    const deps = extractDeps(tokens);
    const decls = declarationsOf(text);
    index.tokensByFile.set(rel, tokens);
    index.depsByFile.set(rel, deps);
    if (isTestFile(rel)) {
      index.testFiles.push(rel);
      index.testText.set(rel, text);
      index.testDecls.set(rel, new Set(decls.map((d) => d.name)));
    } else {
      const lines = text.split(/\r?\n/);
      for (const d of decls) index.entries.push(makeEntry(rel, d, lines));
    }
    return true;
  } catch {
    return false;
  }
}

function buildIndex(root, files) {
  const index = {
    entries: [], tokensByFile: new Map(), depsByFile: new Map(), testFiles: [], testText: new Map(), testDecls: new Map(),
    targets: new Map(), fileSet: null, skipped: 0, truncated: false,
  };
  let total = 0;
  for (const rel of files) {
    const src = readSource(root, rel);
    total += src === null ? 0 : Buffer.byteLength(src);
    if (total > LIMITS.maxTotalBytes) { index.truncated = true; break; }
    if (src === null || !indexFile(index, rel, src)) index.skipped++;
  }
  index.fileSet = new Set(index.tokensByFile.keys());
  return index;
}

// Moduli (percorsi) che il file importa con spec relativi.
function targetsOf(index, file) {
  if (!index.targets.has(file)) {
    const found = new Set();
    for (const d of index.depsByFile.get(file) || []) {
      const t = d.spec && isRelative(d.spec) ? resolveSpec(file, d.spec, index.fileSet) : null;
      if (t) found.add(t);
    }
    index.targets.set(file, found);
  }
  return index.targets.get(file);
}

function isCaller(entry, file, index) {
  if (index.testText.has(file)) return false;
  const tokens = index.tokensByFile.get(file);
  if (file === entry.file) return countIdent(tokens, entry.name) >= 2;
  return targetsOf(index, file).has(entry.file) && countIdent(tokens, entry.name) > 0;
}

function isNomina(entry, file, index) {
  const base = path.posix.basename(entry.file).replace(/\.[^.]*$/, '');
  return !index.testDecls.get(file).has(entry.name) && countTextual(index.testText.get(file), base) > 0;
}

function testFor(entry, index) {
  let nomina = null;
  for (const file of index.testFiles) {
    if (countIdent(index.tokensByFile.get(file), entry.name) === 0) continue;
    if (targetsOf(index, file).has(entry.file)) return { file, kind: 'importa' };
    if (!nomina && isNomina(entry, file, index)) nomina = { file, kind: 'nomina' };
  }
  return nomina;
}

function usageOf(entry, index) {
  const callers = [...index.tokensByFile.keys()].filter((f) => isCaller(entry, f, index));
  return { callerFiles: callers.length, sample: callers.slice(0, 3), test: testFor(entry, index) };
}

function hasAny(set, forms) {
  for (const f of forms) if (set.has(f)) return true;
  return false;
}

function docFreq(concepts, entries) {
  return concepts.map((c) => entries.filter((e) => hasAny(e.fields.name, c.forms) || hasAny(e.fields.comment, c.forms)).length);
}

// Un risultato sostenuto da un solo concetto vale se piu della meta dei concetti compare nel progetto.
function majorityKnown(dfs) {
  return 2 * dfs.filter((d) => d > 0).length > dfs.length;
}

function bestField(fields, forms) {
  for (const [field, weight] of FIELD_WEIGHTS) if (hasAny(fields[field], forms)) return { field, weight };
  return null;
}

function scoreEntry(entry, concepts, dfs, n) {
  let base = 0;
  let core = false;
  const why = [];
  concepts.forEach((c, i) => {
    const hit = bestField(entry.fields, c.forms);
    if (!hit) return;
    base += hit.weight * Math.log((n + 1) / (dfs[i] + 1));
    why.push(`${c.word}:${hit.field}`);
    core = core || hit.weight >= 2;
  });
  return { base, why, core };
}

function threshold(n) {
  return 1.95 * Math.log(n + 1);
}

// Chiavi d'ordinamento: punteggio, esportata, chiamanti, test, percorso corto, nome, file.
const ORDER = [
  (x) => -x.score, (x) => -Number(x.entry.exported), (x) => -x.usage.callerFiles, (x) => -Number(Boolean(x.usage.test)),
  (x) => x.entry.file.length, (x) => x.entry.name, (x) => x.entry.file,
];

const sign = (x, y) => (x < y ? -1 : Number(x > y));

function compare(a, b) {
  return ORDER.reduce((acc, key) => acc || sign(key(a), key(b)), 0);
}

// Unisce per nome tenendo la voce migliore.
function rank(scored, limit) {
  const byName = new Map();
  for (const it of scored.slice().sort(compare)) {
    if (!byName.has(it.entry.name)) byName.set(it.entry.name, it);
  }
  return [...byName.values()].slice(0, limit);
}

// Altri file non di test dell'indice che dichiarano lo stesso nome.
function alsoInOf(index, entry) {
  const files = new Set(index.entries.filter((e) => e.name === entry.name).map((e) => e.file));
  files.delete(entry.file);
  return files.size;
}

function mainLine(r, i) {
  const t = r.test ? `${r.test.kind} ${r.test.file}` : 'nessuno';
  return `${i}. ${r.signature} ${r.file}:${r.line} ${r.exported ? 'esportata' : 'locale'}; usata in ${r.usage.callerFiles} file; test: ${t}`;
}

function extraLine(r) {
  const parts = [];
  if (r.comment) parts.push(`«${clip(r.comment, 120)}»`);
  if (r.alsoIn > 0) parts.push(`[anche in ${r.alsoIn} ${r.alsoIn === 1 ? 'altro' : 'altri'} file]`);
  return parts.length ? '   ' + parts.join(' ') : null;
}

function headLine(res, m) {
  const s = res.scanned;
  const cut = s.truncated ? ` (elenco troncato a ${s.files} file)` : '';
  return `Riuso: ${m} ${m === 1 ? 'funzione' : 'funzioni'} per «${res.query}» (${s.files} file letti, ${s.skipped} saltati)${cut}`;
}

// m risultati, commenti solo sui primi e.
function render(res, m, e) {
  const lines = [headLine(res, m)];
  res.results.slice(0, m).forEach((r, i) => {
    lines.push(mainLine(r, i + 1));
    const extra = i < e ? extraLine(r) : null;
    if (extra) lines.push(extra);
  });
  lines.push(FOOT);
  return lines.join('\n');
}

function shrinkSteps(n) {
  const steps = [];
  for (let e = n; e >= 0; e--) steps.push([n, e]);
  for (let m = n - 1; m >= 1; m--) steps.push([m, 0]);
  return steps;
}

function formatText(res) {
  const n = res.results.length;
  if (n === 0) {
    return `Riuso: nessuna funzione sopra la soglia per «${res.query}» (${res.scanned.files} file letti). Scrivi il codice nuovo o riformula con i nomi tecnici in inglese.`;
  }
  let out = '';
  for (const [m, e] of shrinkSteps(n)) {
    out = render(res, m, e);
    if (Buffer.byteLength(out) <= LIMITS.maxText) break;
  }
  return out;
}

function formatJson(res) {
  const results = res.results.slice();
  let out = JSON.stringify(res);
  while (Buffer.byteLength(out) > LIMITS.maxJson && results.length > 1) {
    results.pop();
    out = JSON.stringify({ ...res, results });
  }
  return out;
}

const round2 = (x) => Math.round(x * 100) / 100;

function toResult(it, alsoIn) {
  const e = it.entry;
  return {
    name: e.name, kind: e.kind, file: e.file, line: e.line, endLine: e.endLine, signature: e.signature, exported: e.exported,
    comment: e.comment, score: round2(it.score), why: it.why,
    usage: { callerFiles: it.usage.callerFiles, sample: it.usage.sample }, test: it.usage.test, alsoIn,
  };
}

// Candidati per base; utilizzo e moltiplicatore solo sui primi TOP_USAGE.
function scoreAll(index, concepts) {
  const n = index.entries.length;
  const dfs = docFreq(concepts, index.entries);
  const top = index.entries.map((entry) => ({ entry, ...scoreEntry(entry, concepts, dfs, n) }))
    .filter((s) => s.core && (majorityKnown(dfs) || s.why.length >= 2)).sort((a, b) => b.base - a.base).slice(0, TOP_USAGE);
  return top.map((s) => {
    const usage = usageOf(s.entry, index);
    const mult = (s.entry.exported ? 1.2 : 1) * (1 + 0.05 * Math.min(usage.callerFiles, 4));
    return { entry: s.entry, score: s.base * mult, why: s.why, usage };
  });
}

function search(root, goal, { limit = 5 } = {}) {
  const concepts = queryConcepts(goal);
  if (concepts.length === 0) throw new UsageError('obiettivo senza termini utili');
  const list = listFiles(root);
  const index = buildIndex(root, list.files);
  const thr = threshold(index.entries.length);
  const kept = scoreAll(index, concepts).filter((it) => it.score >= thr);
  const results = rank(kept, limit).map((it) => toResult(it, alsoInOf(index, it.entry)));
  return {
    version: 1, query: goal, concepts: concepts.map((c) => c.word), threshold: round2(thr),
    results,
    scanned: { files: index.tokensByFile.size, skipped: index.skipped, truncated: list.truncated || index.truncated, source: list.source },
  };
}

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function fail(stderr, e) {
  const known = e instanceof UsageError || e instanceof EnvError;
  stderr.write(`reuse-search: ${known ? e.message : 'errore interno: ' + e.message}\n`);
  return e instanceof UsageError ? 2 : 3;
}

// Esegue la richiesta e restituisce testo e codice di uscita, senza scrivere.
function execute(argv, cwd) {
  const a = parseArgs(argv);
  if (a.help) return { out: HELP, code: 0 };
  const root = path.resolve(cwd, a.root || '.');
  if (!isDir(root)) throw new EnvError('radice non leggibile: ' + root);
  const res = search(root, a.goal, { limit: a.limit });
  return { out: (a.json ? formatJson(res) : formatText(res)) + '\n', code: res.results.length ? 0 : 1 };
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
  parseArgs, splitIdent, stem, wordsOf, queryConcepts, keepFile, listFiles, readSource, buildIndex, usageOf,
  docFreq, majorityKnown, scoreEntry, threshold, rank, formatText, formatJson, search, main, GLOSSARY, LIMITS,
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr, cwd: process.cwd() });
}
