'use strict';
// Gate formale: modelli TLC, query Z3 e test citati, giudicati insieme per proprietà.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn: nodeSpawn } = require('node:child_process');
const { judgeTlc, judgeZ3, tlcArgs, z3Args } = require('./lib/judge.cjs');
const { runPool, defaultLimit } = require('./lib/pool.cjs');
const { validateProperties, indexResults, judgeCode, propertyStatus } = require('./lib/coverage.cjs');

const ROOT = path.resolve(__dirname, '..');
const TLC_MODEL = ['regge', 'raggiungibilita'];
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// ---- argomenti ----

const positive = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? null : `valore non valido: ${v}`);
const SETTERS = {
  '--property': (o, v) => { o.filter = v.split(',').filter(Boolean); },
  '--json': (o, v) => { o.json = v; },
  '--suite': (o, v) => { o.suite = v; },
  '--timeout-tlc': (o, v) => positive(v) || void (o.tlc = Number(v)),
  '--timeout-z3': (o, v) => positive(v) || void (o.z3 = Number(v)),
};

// Applica un argomento: restituisce il nuovo indice e l'eventuale errore
function applyArg(o, argv, i) {
  const a = argv[i];
  if (a === '--strict') { o.strict = true; return { next: i + 1 }; }
  if (!SETTERS[a]) return { error: `argomento ignoto: ${a}` };
  if (argv[i + 1] === undefined) return { error: `valore mancante per ${a}` };
  const error = SETTERS[a](o, argv[i + 1]);
  return error ? { error } : { next: i + 2 };
}

function parseArgs(argv) {
  const o = { strict: false, filter: null, json: null, suite: null, tlc: 120, z3: 60 };
  for (let i = 0; i < argv.length;) {
    const r = applyArg(o, argv, i);
    if (r.error) return { error: r.error };
    i = r.next;
  }
  return { opts: o };
}

// ---- piano ----

const casesOf = (p) => [...p.tlc.regge, ...p.tlc.mutanti, ...p.tlc.raggiungibilita];

// Id scelti, casi TLC unici (ordinati) e proprietà con query Z3
function plan(doc, filter) {
  const props = doc.properties;
  const ids = filter || Object.keys(props);
  for (const id of ids) if (!props[id]) throw new Error(`proprietà ignota: ${id}`);
  const cases = [...new Set(ids.flatMap((id) => casesOf(props[id])))].sort();
  return { ids, cases, z3: ids.filter((id) => props[id].z3 === true) };
}

// ---- processi ----

// Raccoglie l'output e applica il timeout con kill diretto
function watch(child, o, finish) {
  const take = (d) => finish.add(String(d));
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  child.on('error', (error) => finish.end({ error }));
  child.on('close', (code) => finish.end({ code }));
  if (o.timeoutMs) finish.timer(setTimeout(() => finish.expire(() => child.kill()), o.timeoutMs));
}

function exec(spawn, cmd, args, o) {
  return new Promise((resolve) => {
    const s = { out: '', done: false, timedOut: false, timer: null, start: Date.now() };
    const finish = {
      add: (d) => { s.out += d; },
      timer: (t) => { s.timer = t; },
      expire: (kill) => { s.timedOut = true; kill(); },
      end: (extra) => {
        if (s.done) return;
        s.done = true;
        clearTimeout(s.timer);
        resolve({ out: s.out, code: null, timedOut: s.timedOut, ms: Date.now() - s.start, ...extra });
      },
    };
    let child;
    try {
      child = spawn(cmd, args, { cwd: o.cwd, env: o.env, windowsHide: true });
    } catch (error) {
      return finish.end({ error });
    }
    watch(child, o, finish);
    child.stdin.on('error', () => {});
    child.stdin.end(o.input);
  });
}

const TAIL = 400;
const REASON = 300;
// Con ok falso la diagnosi: ultime battute dell'output
const entry = (id, r, verdict) => ({
  id, ok: verdict.ok, exit: r.code, ms: r.ms, reason: verdict.reason,
  ...(verdict.ok ? {} : { coda: r.out.slice(-TAIL) }),
});

async function runTlc(d, c, tlaDir) {
  const metadir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlc-'));
  try {
    // tmpdir per caso: JVM in parallelo non estraggono i moduli standard nella stessa directory
    const args = [`-Djava.io.tmpdir=${metadir}`, ...tlcArgs(d.tools.jar, c, metadir)];
    const r = await exec(d.spawn, d.tools.java, args, { cwd: path.join(d.cwd, tlaDir), timeoutMs: d.opts.tlc * 1000 });
    return entry(c.id, r, judgeTlc(c, r));
  } finally {
    fs.rmSync(metadir, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function runQuery(d, q) {
  const r = await exec(d.spawn, d.tools.z3, z3Args(d.opts.z3), { cwd: d.cwd, input: q.text, timeoutMs: d.opts.z3 * 1000 + 5000 });
  return { ...entry(q.id, r, judgeZ3(q, r)), kind: q.kind, property: q.property };
}

// Test citati: reporter proprio su file temporaneo, senza NODE_TEST_CONTEXT
async function runTests(d, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-tests-'));
  const dest = path.join(dir, 'results.jsonl');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const args = ['--test', '--test-reporter=./formal/test-reporter.cjs', `--test-reporter-destination=${dest}`, ...files];
  try {
    await exec(d.spawn, process.execPath, args, { cwd: d.cwd, env });
    return fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8').split(/\r?\n/).filter(Boolean) : [];
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

// ---- dati e giudizio ----

const DEFAULT_SUITE = {
  properties: 'formal/properties.json', findings: null, cases: 'formal/tla/cases.json',
  expected: 'formal/z3/expected.json', queries: null, tlaDir: 'formal/tla',
};
const SUITE_KEYS = ['properties', 'findings', 'cases', 'queries', 'expected', 'tlaDir'];

// Percorso relativo alla radice e senza `..`
function safeRel(rel, what) {
  const bad = typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..');
  if (bad) throw new Error(`percorso non valido (${what}): ${rel}`);
  return rel;
}

function readJson(root, rel) {
  let text;
  try {
    text = fs.readFileSync(path.join(root, rel), 'utf8');
  } catch {
    throw new Error(`file assente: ${rel}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`JSON non valido: ${rel}`);
  }
}

function readSuite(root, file) {
  const s = readJson(root, safeRel(file, 'suite'));
  if (s === null || typeof s !== 'object') throw new Error(`JSON non valido: ${file}`);
  for (const k of SUITE_KEYS) if (s[k] === undefined) throw new Error(`chiave mancante in ${file}: ${k}`);
  SUITE_KEYS.forEach((k) => safeRel(s[k], `${file}: ${k}`));
  return s;
}

function loadData(root, suite) {
  const s = suite ? readSuite(root, suite) : DEFAULT_SUITE;
  const props = readJson(root, s.properties);
  const queriesFile = suite ? path.join(root, s.queries) : path.join(__dirname, 'z3', 'queries.cjs');
  return {
    props,
    findings: readJson(root, s.findings || props.registry).findings,
    cases: readJson(root, s.cases).cases,
    expected: readJson(root, s.expected),
    queries: require(queriesFile).queries(),
    tlaDir: s.tlaDir,
  };
}

const modelKind = (k) => k !== 'mutation';
const fixed = (list) => ({ ok: list.every((r) => r.ok), casi: list });

// Esiti di modello e mutanti di una proprietà
function sections(prop, caseRes, queryRes) {
  const pick = (kinds) => kinds.flatMap((k) => prop.tlc[k]).map((c) => caseRes.get(c));
  const slim = ({ kind, property, ...r }) => r;
  const mine = queryRes.filter((q) => q.property === prop.id);
  const model = fixed(pick(TLC_MODEL));
  const mut = fixed(pick(['mutanti']));
  const query = (flag) => mine.filter((q) => modelKind(q.kind) === flag);
  model.query = query(true).map(slim);
  mut.query = query(false).map(slim);
  model.ok = model.ok && model.query.every((r) => r.ok);
  mut.ok = mut.ok && mut.query.every((r) => r.ok);
  return { modello: model, mutanti: mut };
}

function judgeAll(d, data, chosen, caseRes, queryRes, index) {
  return chosen.ids.map((id) => {
    const prop = { id, ...data.props.properties[id] };
    const s = sections(prop, caseRes, queryRes);
    const codice = judgeCode(prop, index, data.findings);
    const st = propertyStatus({ ...s, codice }, d.opts.strict);
    return { id, stato: st.stato, modello: s.modello, mutanti: s.mutanti, codice, motivi: st.motivi, fatale: st.fatale };
  });
}

// ---- esecuzione ----

// Query il cui testo non coincide con lo sha atteso
function alteredQuery(queries, expected) {
  const want = new Map(expected.map((e) => [e.id, e.sha256]));
  return queries.find((q) => sha256(q.text) !== want.get(q.id));
}

const citedFiles = (props, ids) => [...new Set(ids.flatMap((id) => Object.values(props[id].casi).flat().map((e) => e.file)))];

async function collect(d, data, chosen) {
  const byId = new Map(data.cases.map((c) => [c.id, c]));
  const queries = data.queries.filter((q) => chosen.z3.includes(q.property));
  const tasks = [
    ...chosen.cases.map((c) => () => runTlc(d, byId.get(c), data.tlaDir || 'formal/tla')),
    ...queries.map((q) => () => runQuery(d, q)),
  ];
  const res = await runPool(tasks, defaultLimit(d.os));
  const caseRes = new Map(res.slice(0, chosen.cases.length).map((r) => [r.id, r]));
  const files = citedFiles(data.props.properties, chosen.ids);
  const lines = files.length ? await d.tests(d, files) : [];
  return { caseRes, queryRes: res.slice(chosen.cases.length), index: indexResults(lines) };
}

function report(d, tools, rows, errors, exit) {
  const verified = rows.filter((r) => r.stato === 'verificata').length;
  const props = rows.map(({ fatale, ...r }) => r);
  const esito = { exit, verificate: verified, totale: rows.length, errori: errors };
  return { version: 1, strict: d.opts.strict, tools, properties: props, esito };
}

const lineOf = (r) => (r.motivi.length ? `${r.id} ${r.stato}: ${r.motivi.join('; ')}` : `${r.id} ${r.stato}`);

// Una riga per ogni caso o query non ok di una proprietà
function failures(row) {
  const parts = [row.modello, row.mutanti];
  const bad = parts.flatMap((p) => [...p.casi, ...p.query]).filter((r) => !r.ok);
  return bad.map((r) => `  ${row.id} ${r.id}: ${r.reason}`);
}

// Giudica tutto, stampa e scrive il JSON; restituisce l'exit
async function execute(d, data, chosen) {
  const got = await collect(d, data, chosen);
  const rows = judgeAll(d, data, chosen, got.caseRes, got.queryRes, got.index.index);
  const exit = rows.some((r) => r.fatale) || got.index.errors.length ? 1 : 0;
  const rep = report(d, d.tools, rows, got.index.errors, exit);
  rows.forEach((r) => d.out(lineOf(r)));
  rows.flatMap(failures).forEach((l) => d.out(l));
  got.index.errors.forEach((e) => d.out('risultati dei test non validi: ' + e.slice(0, REASON)));
  d.out(`gate formale: ${rep.esito.verificate}/${rep.esito.totale} verificate, exit ${exit}`);
  if (d.opts.json) d.write(d.opts.json, JSON.stringify(rep, null, 2) + '\n');
  return exit;
}

// Dati e piano validi oppure un exit 2 con il motivo
function prepare(d) {
  try {
    const data = d.load(d.cwd, d.opts.suite);
    const errors = validateProperties(data.props, data.cases, data.queries, data.findings);
    if (errors.length) return { fail: errors.join('\n') };
    return { data, chosen: plan(data.props, d.opts.filter) };
  } catch (e) {
    return { fail: e.message };
  }
}

function makeDeps(opts, deps) {
  return {
    spawn: nodeSpawn, os, cwd: ROOT, load: loadData, tests: runTests,
    write: (f, t) => fs.writeFileSync(f, t),
    out: (s) => process.stdout.write(s + '\n'),
    err: (s) => process.stderr.write(s + '\n'),
    tools: () => require('../tools/formal-tools/formal-tools.cjs').resolve(),
    ...deps, opts,
  };
}

async function main(argv, deps = {}) {
  const parsed = parseArgs(argv);
  const d = makeDeps(parsed.opts, deps);
  if (parsed.error) return (d.err(parsed.error), 2);
  const prep = prepare(d);
  if (prep.fail) return (d.err(prep.fail), 2);
  const bad = alteredQuery(prep.data.queries, prep.data.expected);
  if (bad) return (d.err(`testo della query ${bad.id} diverso dall'atteso`), 1);
  try {
    d.tools = d.tools();
  } catch (e) {
    return (d.err(e.message), 1);
  }
  return execute(d, prep.data, prep.chosen);
}

module.exports = { main, plan, loadData };

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
