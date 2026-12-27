'use strict';
// Lettore dei requisiti con versione: parser, digest dei criteri, stato e CLI status.
// Il testo dell'accettazione non e' firmato: si rileva l'incoerenza, non la frode.
// Il kit non dipende da tools/: il lettore del front matter e' minimo e locale.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const REQUIRED = ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'validTo', 'supersedes', 'sourceRef'];
const MAY_BE_EMPTY = ['validTo', 'supersedes'];
const STATUSES = ['attivo', 'superato'];
const KEY_RE = /^([A-Za-z]+):(.*)$/;
const REVISION_RE = /^[1-9]\d*$/;
const CRITERION_RE = /^- ([A-Z]+-\d{2,})( \(ritirato\))?: (.{1,300})$/;
const ACCEPTANCE_RE = /^- ([A-Z]+-\d{2,}) r(\d+) ([0-9a-f]{12}) (\d{4}-\d{2}-\d{2}) review=([0-9a-f]{8})$/;
const REQUIREMENTS_DIR = 'docs/requisiti';
const USAGE = 'Uso: requirements.cjs status [file...] | accept <REVIEW_ID>';
const PLAN_FILE_RE = /^docs\/requisiti\/[^/\\]+\.md$/;

function normalizeText(text) {
  return String(text).normalize('NFC').replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

function criterionDigest(id, text) {
  const data = `${id}\n${normalizeText(text)}`;
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 12);
}

function fail(reason, file) {
  return `Errore: ${reason} in ${file}.`;
}

function isFence(line) {
  return line.trimEnd() === '---';
}

function splitFrontMatter(lines) {
  if (!isFence(lines[0])) return null;
  const rest = lines.slice(1);
  const end = rest.findIndex(isFence);
  if (end < 0) return null;
  return { head: rest.slice(0, end), body: rest.slice(end + 1) };
}

function readMeta(head) {
  const meta = {};
  for (const line of head) {
    const m = KEY_RE.exec(line);
    if (m) meta[m[1]] = m[2].trim();
  }
  return meta;
}

function filled(meta, key) {
  return Object.hasOwn(meta, key) && meta[key] !== '';
}

function when(cond, message) {
  return cond ? [message] : [];
}

function ruleMissing(meta, file) {
  const missing = REQUIRED.filter((k) => !Object.hasOwn(meta, k) || (meta[k] === '' && !MAY_BE_EMPTY.includes(k)));
  return missing.map((k) => fail(`campo obbligatorio mancante: ${k}`, file));
}

function ruleType(meta, file) {
  return when(filled(meta, 'type') && meta.type !== 'Requirement', fail('type diverso da Requirement', file));
}

function ruleStatus(meta, file) {
  return when(filled(meta, 'status') && !STATUSES.includes(meta.status), fail('status non valido', file));
}

function ruleRevision(meta, file) {
  return when(filled(meta, 'revision') && !REVISION_RE.test(meta.revision), fail('revision non intera positiva', file));
}

function validateMeta(meta, file) {
  const rules = [ruleMissing, ruleType, ruleStatus, ruleRevision];
  return rules.flatMap((rule) => rule(meta, file));
}

function toRevision(value) {
  return REVISION_RE.test(String(value)) ? Number(value) : NaN;
}

function applyMeta(res, head) {
  const meta = readMeta(head);
  res.errors.push(...validateMeta(meta, res.file));
  meta.revision = toRevision(meta.revision);
  res.meta = meta;
}

function badLine(res, line) {
  res.errors.push(`Errore: riga non valida in ${res.file}: ${line}.`);
}

function addCriterion(res, line) {
  const m = CRITERION_RE.exec(line);
  if (!m) return badLine(res, line);
  res.criteria.push({ id: m[1], text: m[3], retired: Boolean(m[2]) });
}

function addAcceptance(res, line) {
  const m = ACCEPTANCE_RE.exec(line);
  if (!m) return badLine(res, line);
  res.acceptances.push({ id: m[1], revision: Number(m[2]), digest: m[3], date: m[4], review: m[5] });
}

const HANDLERS = new Map([['Criteri', addCriterion], ['Accettazioni', addAcceptance]]);

function collect(lines, res) {
  let section = '';
  for (const line of lines) {
    if (line.startsWith('## ')) section = line.slice(3).trim();
    else if (line.startsWith('- ') && HANDLERS.has(section)) HANDLERS.get(section)(res, line);
  }
}

function emptyRequirement(file) {
  return { file, meta: { revision: NaN }, criteria: [], acceptances: [], errors: [] };
}

function parseRequirement(text, file) {
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  const res = emptyRequirement(file);
  const fm = splitFrontMatter(lines);
  if (fm) applyMeta(res, fm.head);
  else res.errors.push(fail('front matter mancante', file));
  collect(fm ? fm.body : lines, res);
  return res;
}

function lastAcceptance(req, id) {
  return req.acceptances.filter((a) => a.id === id).pop();
}

function entry(id, state, line) {
  return { id, state, line };
}

function judge(req, c, acc) {
  if (acc.digest === criterionDigest(c.id, c.text)) return entry(c.id, 'accettato', `${c.id} accettato (r${acc.revision})`);
  if (acc.revision < req.meta.revision) {
    return entry(c.id, 'da rivalutare', `${c.id} da rivalutare: testo cambiato dopo l'accettazione r${acc.revision}`);
  }
  const msg = `Errore: ${c.id} cambiato senza aumentare revision (accettato a r${acc.revision}, file a r${req.meta.revision}).`;
  return entry(c.id, 'errore', msg);
}

function stateOf(req, c) {
  if (c.retired) return entry(c.id, 'ritirato', `${c.id} ritirato`);
  const acc = lastAcceptance(req, c.id);
  if (!acc) return entry(c.id, 'mai accettato', `${c.id} mai accettato`);
  return judge(req, c, acc);
}

function statusOf(req) {
  return req.criteria.map((c) => stateOf(req, c));
}

function repeated(ids) {
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

function duplicateErrors(req) {
  return repeated(req.criteria.map((c) => c.id)).map((id) => `Errore: ID ripetuto ${id} in ${req.file}.`);
}

function orphanErrors(req) {
  const known = new Set(req.criteria.map((c) => c.id));
  const orphans = [...new Set(req.acceptances.map((a) => a.id))].filter((id) => !known.has(id));
  return orphans.map((id) => `Errore: accettazione di ${id} senza criterio corrispondente.`);
}

function checkRequirement(req) {
  const states = statusOf(req).filter((s) => s.state === 'errore').map((s) => s.line);
  return [...req.errors, ...duplicateErrors(req), ...orphanErrors(req), ...states];
}

function displayName(file) {
  return String(file).replace(/\\/g, '/');
}

function readRequirement(cwd, file) {
  const name = displayName(file);
  try {
    return parseRequirement(fs.readFileSync(path.resolve(cwd, file), 'utf8'), name);
  } catch {
    const res = emptyRequirement(name);
    res.errors.push(fail('file illeggibile', name));
    return res;
  }
}

function listDefault(cwd) {
  try {
    const names = fs.readdirSync(path.join(cwd, REQUIREMENTS_DIR));
    return names.filter((n) => n.endsWith('.md') && n !== 'README.md').sort().map((n) => `${REQUIREMENTS_DIR}/${n}`);
  } catch {
    return [];
  }
}

function statusFile(cwd, file, io) {
  const req = readRequirement(cwd, file);
  const errors = checkRequirement(req);
  const entries = statusOf(req).filter((e) => e.state !== 'errore');
  errors.forEach((line) => io.err(line));
  entries.forEach((e) => io.out(e.line));
  const stale = entries.some((e) => e.state === 'da rivalutare');
  return errors.length === 0 && !stale ? 0 : 1;
}

function runStatus(files, io) {
  const list = files.length > 0 ? files : listDefault(io.cwd);
  if (list.length === 0) {
    io.out('Nessun requisito trovato.');
    return 0;
  }
  const codes = list.map((file) => {
    if (list.length > 1) io.out(`${displayName(file)}:`);
    return statusFile(io.cwd, file, io);
  });
  return codes.some((code) => code !== 0) ? 1 : 0;
}

function requirementPath(file) {
  const ok = typeof file === 'string' && PLAN_FILE_RE.test(file) && !file.includes('..') && file !== `${REQUIREMENTS_DIR}/README.md`;
  if (!ok) throw new Error('requirement deve essere un file .md di docs/requisiti.');
  return file;
}

function loadForPlan(root, file) {
  let text;
  try {
    text = fs.readFileSync(path.resolve(root, file), 'utf8');
  } catch {
    throw new Error(`Requisito non trovato: ${file}.`);
  }
  const req = parseRequirement(text, file);
  const [first] = checkRequirement(req);
  if (first) throw new Error(first.replace(/^Errore: /, ''));
  if (req.meta.status === 'superato') throw new Error(`Requisito superato: ${file}.`);
  return req;
}

function citedIds(spec) {
  const list = Array.isArray(spec.criteria) ? spec.criteria : [];
  if (list.length === 0) throw new Error('Un piano con requirement deve citare almeno un criterio.');
  return list.map((c) => c.id);
}

function digestsFor(req, ids) {
  const digests = {};
  for (const id of ids) {
    const found = req.criteria.find((c) => c.id === id && !c.retired);
    if (!found) throw new Error(`Criterio ${id} assente o ritirato nel requisito ${req.file}.`);
    digests[id] = criterionDigest(id, found.text);
  }
  return digests;
}

function planRequirement(root, spec) {
  if (!spec || spec.requirement === undefined) return undefined;
  const file = requirementPath(spec.requirement);
  const req = loadForPlan(root, file);
  const ids = citedIds(spec);
  return { file, id: req.meta.id, revision: req.meta.revision, digests: digestsFor(req, ids) };
}

function currentDigests(root, ref) {
  try {
    const req = parseRequirement(fs.readFileSync(path.resolve(root, ref.file), 'utf8'), ref.file);
    return Object.fromEntries(req.criteria.filter((c) => !c.retired).map((c) => [c.id, criterionDigest(c.id, c.text)]));
  } catch {
    return {};
  }
}

function hasTests(c) {
  return Array.isArray(c.tests);
}

function provenIds(plan, review) {
  const met = new Set((review.criteria || []).filter((c) => c.outcome === 'soddisfatto').map((c) => c.id));
  return (plan.criteria || []).filter((c) => hasTests(c) && met.has(c.id)).map((c) => c.id);
}

function assertUnchanged(root, ref) {
  const now = currentDigests(root, ref);
  const changed = Object.keys(ref.digests).find((id) => now[id] !== ref.digests[id]);
  if (changed) throw new Error(`Requisito cambiato dopo il piano: ${changed}; prepara un nuovo piano.`);
}

function acceptanceLines(root, reviewId, today) {
  const delivery = require('./delivery.cjs');
  const plan = delivery.loadPlan(root, reviewId);
  if (!plan.requirementRef) throw new Error('Il piano non cita un requisito.');
  const review = delivery.loadReview(root, reviewId);
  const ids = review && review.acceptance !== 'blocked' ? provenIds(plan, review) : [];
  if (ids.length === 0) throw new Error('La review non è provata: nessuna accettazione.');
  const ref = plan.requirementRef;
  assertUnchanged(root, ref);
  return ids.map((id) => `- ${id} r${ref.revision} ${ref.digests[id]} ${today} review=${reviewId.slice(0, 8)}`);
}

function localDay(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function resolveToday(value) {
  if (typeof value === 'function') return value();
  return value === undefined ? localDay() : value;
}

function runAccept(args, io) {
  if (!args[0]) {
    io.err(USAGE);
    return 2;
  }
  try {
    acceptanceLines(io.cwd, args[0], resolveToday(io.today)).forEach((line) => io.out(line));
    return 0;
  } catch (error) {
    io.err(`Errore: ${error.message}`);
    return 1;
  }
}

function withDefaults(io) {
  const given = io || {};
  return {
    cwd: given.cwd || process.cwd(),
    out: given.out || ((line) => process.stdout.write(`${line}\n`)),
    err: given.err || ((line) => process.stderr.write(`${line}\n`)),
    today: given.today,
  };
}

function main(argv, io) {
  const env = withDefaults(io);
  const [command, ...rest] = argv || [];
  if (command === 'status') return runStatus(rest, env);
  if (command === 'accept') return runAccept(rest, env);
  env.err(USAGE);
  return 2;
}

module.exports = { normalizeText, criterionDigest, parseRequirement, checkRequirement, statusOf, planRequirement, acceptanceLines, main };

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
