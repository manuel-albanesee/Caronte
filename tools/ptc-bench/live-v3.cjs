#!/usr/bin/env node
'use strict';
// Runner live v3: misura A/C delle ricette PTC con `claude -p` sugli scenari B01-B04.
// Contratto: .icm/ptc-bench-v3-live/01_runner/CONTEXT.md. Solo libreria standard e moduli del kit.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const scen = require('./scenarios-v3.cjs');
const metrics = require('./metrics-v3.cjs');
const bench = require('./ptc-bench.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const MODEL = 'claude-sonnet-5-5';
const DEFAULT_SEED = 20260512;
const MAX_BUDGET = 10;
const real = require('./real-cases.cjs');
const SCENARIO_IDS = ['B01', 'B02', 'B03', 'B04'];
const SIZES = { B01: 10, B02: 10, B03: 30, B04: 50 };
const SUITES = {
  sintetici: { ids: SCENARIO_IDS, sizes: SIZES, runId: 'ptc-bench-v3-live-001' },
  reali: { ids: real.CASE_IDS, sizes: Object.fromEntries(real.CASE_IDS.map((id) => [id, 1])), runId: 'ptc-real-cases-001' },
};
const PROFILES = ['lettura', 'bash'];
const REPS_MIN = 3, REPS_MAX = 6;
const suiteOf = (name) => SUITES[name || 'sintetici'];
const PTC_RUN = 'mcp__ptc__ptc_run';
const TOOLS = { A: 'Read,Grep,Glob', C: 'Read,Grep,Glob,mcp__ptc__ptc_run,mcp__ptc__ptc_validate' };
const E_CODES = /\bE_[A-Z_]+\b/g;
const SESSION_TIMEOUT_MS = 600000;

// ---------- piano e prompt ----------
// Casi scelti con --cases (meta.cases) oppure tutti quelli della suite.
const casesOf = (meta) => (Array.isArray(meta.cases) ? meta.cases : suiteOf(meta.suite).ids);

// Motivo del rifiuto di un elenco di casi (null se valido): ids della suite, distinti, nell'ordine della suite.
function casesReason(list, suite) {
  if (!Array.isArray(list) || list.length === 0) return 'cases deve essere un elenco non vuoto';
  const order = suiteOf(suite).ids;
  const idx = list.map((id) => order.indexOf(id));
  if (idx.includes(-1)) return 'cases contiene id estranei alla suite';
  return idx.every((v, i) => i === 0 || v > idx[i - 1]) ? null : 'cases deve essere distinto e nell\'ordine della suite';
}

function planLive(seed, suite = 'sintetici', reps = 3, cases = undefined) {
  const s = suiteOf(suite);
  return scen.planRuns({ scenarios: cases || s.ids, variants: ['A', 'C'], states: ['freddo'], reps, seed, sizes: s.sizes });
}

const FORMS = {
  B01: 'Leggi i file in dati/ e restituisci la prima riga di ogni file (stringa vuota se la riga e vuota). Risposta: un array JSON, ordinato per nome file, di oggetti {"path":"<nome file senza dati/>","first":"<prima riga>"}.',
  B02: 'Per ogni file in dati/ conta le righe che contengono TODO e le occorrenze totali di TODO. Risposta: un array JSON, ordinato per nome file, di oggetti {"path":"<nome file senza dati/>","righe":<numero di righe con TODO>,"occorrenze":<numero totale di TODO>}.',
  B03: 'Estrai version e status da ogni file JSON in dati/, distinguendo chiave assente da null. Risposta: un array JSON, ordinato per nome file, di oggetti {"path":"<nome file senza dati/>","version":{"state":"assente|null|valore","value":<solo con valore>},"status":{"state":"assente|null|valore","value":<solo con valore>}}.',
  B04: 'I file in dati/ sono log: il codice e il secondo campo di ogni riga. Calcola i totali per codice e i cinque file con piu righe. Risposta: un oggetto JSON {"total":<righe totali>,"totals":{"<codice>":<n>},"top5":[{"path":"<nome file senza dati/>","count":<numero di righe del file>}]}, con top5 ordinato per count decrescente e, a parita, per path crescente.',
};
Object.assign(FORMS, {
  R1: 'Nel repository leggi lo stato del run ICM .icm/ptc-locale-v2/run.json (manifest e ricevute in .icm/ptc-locale-v2/.state-*). Risposta: un oggetto JSON {"runId":"<id del run>","next":"<id della prima fase non valida, oppure null>","stages":[{"id":"<id fase>","ok":<true|false: la ricevuta della fase e valida e attuale>}]}, con stages nell\'ordine del manifest.',
  R2: 'Trova i file .cjs tracciati da git che contengono righe con isolationStrict oppure CARONTE_ISOLATION e conta tali righe per file. Risposta: un array JSON, ordinato per percorso, di oggetti {"path":"<percorso relativo alla radice>","righe":<numero di righe che contengono almeno una delle due stringhe>}, solo con righe maggiori di 0.',
  R3: 'Nei file install.cjs e auto-update.cjs alla radice conta, per ciascuna delle sottostringhe kitAsset, snapshotAt e previous-files, le righe che la contengono. Risposta: un oggetto JSON {"install.cjs":{"kitAsset":<n>,"snapshotAt":<n>,"previous-files":<n>},"auto-update.cjs":{"kitAsset":<n>,"snapshotAt":<n>,"previous-files":<n>}}.',
  R4: 'Per ogni file .md direttamente in .claude/agents (non ricorsivo) leggi dal frontmatter (blocco iniziale tra --- e ---) i valori delle chiavi name e model: testo dopo i due punti, senza spazi esterni e senza virgolette esterne, null se la chiave manca o e vuota. Risposta: un array JSON, ordinato per percorso, di oggetti {"file":"<percorso relativo alla radice>","name":<valore o null>,"model":<valore o null>}.',
  R5: 'Per ogni file .cjs direttamente in tools/ptc-bench (non ricorsivo) calcola la dimensione in byte e il numero di righe (numero di caratteri a capo, piu 1 se il file non e vuoto e non termina con a capo). Risposta: un array JSON, ordinato per percorso, di oggetti {"path":"<percorso relativo alla radice>","bytes":<byte>,"righe":<righe>}.',
  R6: 'Per ogni file .cjs direttamente in .claude/hooks (non ricorsivo, anche quelli senza require) elenca i moduli relativi richiesti: i percorsi distinti, in ordine crescente (confronto per code unit), presi da require(\'...\') oppure require("...") il cui testo inizia con ./ o ../, ovunque nel file. Risposta: un array JSON, ordinato per percorso, di oggetti {"path":"<percorso relativo alla radice>","moduli":["<percorso del modulo>"]}.',
  R7: 'Per ogni file .cjs tracciato da git sotto .claude/ (ricorsivo) trova i numeri di riga (da 1) che contengono le sottostringhe spawnSync, execFileSync o execSync (processi) e quelli che contengono rmSync o unlinkSync (cancellazioni). Le stringhe sono sottostringhe e i commenti contano. Risposta: un array JSON, ordinato per percorso, di oggetti {"path":"<percorso relativo alla radice>","processi":[<numeri di riga>],"cancellazioni":[<numeri di riga>]}, solo per i file con almeno un array non vuoto.',
  R8: 'Nel file .claude/routing/policy.cjs trova la riga che inizia con "const EFFORTS = " e leggi le stringhe dell\'array, nell\'ordine. Risposta: un oggetto JSON {"riga":<numero di riga da 1>,"valori":["<stringa>"]}; se la costante manca {"riga":null,"valori":[]}.',
});
const ONLY_JSON ='Rispondi con un solo JSON, senza testo attorno.';
const PTC_HINT = 'Lo strumento mcp__ptc__ptc_run e disponibile: quando una ricetta e adatta, preferiscila al piano libero.';

function promptFor(scenario, variant, profile) {
  const base = `${FORMS[scenario]} ${ONLY_JSON}`;
  return variant === 'C' && !profile ? `${base} ${PTC_HINT}` : base;
}

function profileTools(variant, profile) {
  if (profile === 'lettura') return { tools: ['--tools', 'Read,Grep,Glob'], allowed: TOOLS[variant] };
  if (profile === 'bash') return { tools: [], allowed: `${TOOLS[variant]},Bash` };
  return { tools: [], allowed: TOOLS[variant] };
}

function claudeArgs(variant, prompt, profile) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--model', MODEL, '--max-turns', '12', '--max-budget-usd', '1', '--strict-mcp-config'];
  if (variant === 'C') args.push('--mcp-config', '.mcp.json');
  const pt = profileTools(variant, profile);
  return args.concat(pt.tools, ['--allowedTools', pt.allowed]);
}

function sessionEnv(base) {
  const env = { ...base };
  delete env.CARONTE_PTC_MCP;
  delete env.CLAUDE_CONFIG_DIR;
  const fsr = path.join(REPO, '.caronte', '.fsr');
  if (fs.existsSync(fsr)) { env.CARONTE_SKILL_INDEX = fsr; env.FSR_HOME = fsr; }
  return env;
}

// ---------- stream ----------
const contentOf = (m) => (m.message && Array.isArray(m.message.content) ? m.message.content : []);

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => (c && typeof c.text === 'string' ? c.text : '')).join('\n');
}

function applyBlocks(info, m) {
  for (const b of contentOf(m)) {
    if (b && b.type === 'tool_use') {
      info.toolCounts[b.name] = (info.toolCounts[b.name] || 0) + 1;
      if (b.name === PTC_RUN) info.calls.push({ id: b.id, plan: b.input ? b.input.plan : undefined });
    } else if (b && b.type === 'tool_result') {
      info.results.push({ id: b.tool_use_id, text: textOf(b.content) });
    }
  }
}

function applyInit(info, m) {
  if (m.subtype === 'init') info.tools = Array.isArray(m.tools) ? m.tools : [];
}

const HANDLERS = new Map([
  ['system', applyInit],
  ['assistant', applyBlocks],
  ['user', applyBlocks],
  ['result', (info, m) => { info.result = m; }],
]);

function applyMessage(info, m) {
  if (!m || typeof m !== 'object') return;
  if (m.session_id && !info.sessionId) info.sessionId = m.session_id;
  const handler = HANDLERS.get(m.type);
  if (handler) handler(info, m);
}

function parseLiveStream(text) {
  const info = { tools: null, toolCounts: {}, calls: [], results: [], result: null, sessionId: null };
  for (const line of String(text).split('\n')) {
    let m = null;
    try { m = JSON.parse(line); } catch { continue; }
    applyMessage(info, m);
  }
  return info;
}

function recipeOf(plan) {
  let p = plan;
  if (typeof p === 'string') {
    try { p = JSON.parse(p); } catch { return null; }
  }
  return p && typeof p === 'object' && typeof p.recipe === 'string' ? p.recipe : null;
}

function classifyPtc(calls, results) {
  const byId = new Map(results.map((r) => [r.id, r.text]));
  const out = { ptcRun: { total: calls.length, recipe: 0, freePlan: 0, recipes: {} }, ptcErrors: [], retries: 0 };
  let prevFailed = false;
  for (const c of calls) {
    const name = recipeOf(c.plan);
    if (name === null) out.ptcRun.freePlan++;
    else { out.ptcRun.recipe++; out.ptcRun.recipes[name] = (out.ptcRun.recipes[name] || 0) + 1; }
    const codes = String(byId.get(c.id) || '').match(E_CODES) || [];
    if (prevFailed) out.retries++;
    out.ptcErrors.push(...codes);
    prevFailed = codes.length > 0;
  }
  return out;
}

function checkInit(variant, tools) {
  if (tools === null) return null;
  const hasPtc = tools.some((t) => String(t).startsWith('mcp__ptc__'));
  if (variant === 'A') return hasPtc ? 'variante A: presenti tool mcp__ptc__' : null;
  return tools.includes(PTC_RUN) ? null : `variante C: manca il tool ${PTC_RUN}`;
}

// ---------- risposta ----------
function tryParse(s) {
  try { return { value: JSON.parse(s) }; } catch { return null; }
}

function fromStart(text, start) {
  const close = text[start] === '[' ? ']' : '}';
  for (let end = text.lastIndexOf(close); end > start; end = text.lastIndexOf(close, end - 1)) {
    const p = tryParse(text.slice(start, end + 1));
    if (p) return p;
  }
  return null;
}

function extractJson(text) {
  const t = String(text ?? '');
  const whole = tryParse(t.trim());
  if (whole) return whole.value;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '[' && t[i] !== '{') continue;
    const p = fromStart(t, i);
    if (p) return p.value;
  }
  return null;
}

function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
  return v;
}

const sameJson = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

function oracleFor(scenario, seed, size) {
  const sc = scen.SCENARIOS[scenario];
  return sc.oracle(sc.generate(seed, size).spec);
}

function scoreAnswer(text, expected) {
  const answer = extractJson(text);
  return { answer, valid: answer !== null, exact: answer !== null && sameJson(answer, expected) };
}

// ---------- processi e progetto ----------
function spawnPlan(target, args) {
  if (/\.(c|m)?js$/.test(target)) return { file: process.execPath, args: [target, ...args] };
  return { file: target, args };
}

function runProcess({ file, args, cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve({ stdout: out, stderr: err, ...r }); } };
    const child = spawn(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => finish({ code: -1, stderr: String(e.message) }));
    child.on('close', (code) => finish({ code }));
  });
}

const git = (cwd, args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });

async function defaultInstall(root, { env }) {
  const code = 'require(process.argv[1]).install(process.argv[2], false, null, true)';
  const r = await runProcess({ file: process.execPath, args: ['-e', code, path.join(REPO, 'install.cjs'), root], cwd: root, env, timeoutMs: 300000 });
  if (r.code !== 0) throw new Error(`installazione fallita: ${r.stderr.trim().slice(0, 500)}`);
}

function installEnv(base, variant, cfg) {
  const env = { ...base, CLAUDE_CONFIG_DIR: cfg };
  delete env.CARONTE_PTC_MCP;
  if (variant === 'A') env.CARONTE_PTC_MCP = 'off';
  return env;
}

function writeFiles(root, files) {
  for (const f of files) {
    const target = path.join(root, 'dati', f.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.content);
  }
}

const launchesBudget = (entry) => (entry.hooks || []).some((h) => [h.command, ...(h.args || [])].some((v) => typeof v === 'string' && v.includes('coordinator-budget')));
const dropPtc = (matcher) => matcher.replace(new RegExp(`\\|${PTC_RUN}(?=[|)]|$)|${PTC_RUN}\\|`), '');

// Variante C: toglie ptc_run dal matcher delle voci coordinator-budget nella copia temporanea. true se riscrive.
function openPtcForBudget(root) {
  const file = path.join(root, '.claude', 'settings.local.json');
  if (!fs.existsSync(file)) return false;
  const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entries = ((settings.hooks || {}).PreToolUse || []).filter((e) => typeof e.matcher === 'string' && launchesBudget(e));
  const changed = entries.filter((e) => dropPtc(e.matcher) !== e.matcher);
  changed.forEach((e) => { e.matcher = dropPtc(e.matcher); });
  if (changed.length) fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  return changed.length > 0;
}

async function setupProject(row, ctx) {
  const root = fs.mkdtempSync(path.join(ctx.tmpRoot, 'ptc-live-'));
  const cfg = fs.mkdtempSync(path.join(ctx.tmpRoot, 'ptc-live-cfg-'));
  const isReal = ctx.suite === 'reali';
  if (isReal) (ctx.copy || real.writeCopy)(root);
  else writeFiles(root, scen.SCENARIOS[row.scenario].generate(row.seed, row.size).files);
  git(root, ['init', '-q']);
  await ctx.install(root, { variant: row.variant, env: installEnv(ctx.env, row.variant, cfg) });
  if (row.variant === 'C') openPtcForBudget(root);
  git(root, ['add', '-A']);
  git(root, ['-c', 'user.name=ptc-bench', '-c', 'user.email=ptc-bench@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'baseline']);
  return { root, cfg, expected: isReal ? real.oracleFor(row.scenario, root) : undefined };
}

const cleanup = (p) => { fs.rmSync(p.root, { recursive: true, force: true }); fs.rmSync(p.cfg, { recursive: true, force: true }); };

// ---------- riga ----------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Scarti: solo guardia-init e processo. Una risposta senza JSON resta valida (answer null, exact false).
function discardReason(row, info) {
  if (checkInit(row.variant, info.tools)) return 'guardia-init';
  return info.result ? null : 'processo';
}

const num = (v) => (isNum(v) ? v : 0);

function usageFields(r) {
  return {
    costUsd: num(r.total_cost_usd), numTurns: num(r.num_turns), modelEquivalent: bench.modelEquivalent(r.modelUsage),
    permissionDenials: Array.isArray(r.permission_denials) ? r.permission_denials.length : 0,
  };
}

function rowIdFields(row) {
  return { block: row.block, scenario: row.scenario, size: row.size, variant: row.variant, rep: row.rep, position: row.position, seed: row.seed };
}

function buildRow(row, info, expected) {
  const r = info.result || {};
  const score = scoreAnswer(r.result, expected === undefined ? oracleFor(row.scenario, row.seed, row.size) : expected);
  const discard = discardReason(row, info);
  const ptc = classifyPtc(info.calls, info.results);
  return {
    ...rowIdFields(row), ...(expected === undefined ? {} : { expected }), exact: discard === null && score.exact, answer: score.answer, discard,
    ...usageFields(r), tools: info.toolCounts, ptcRun: ptc.ptcRun, ptcErrors: ptc.ptcErrors, retries: ptc.retries, sessionId: info.sessionId,
  };
}

async function runRow(row, ctx) {
  const project = await setupProject(row, ctx);
  try {
    const plan = spawnPlan(ctx.claude, claudeArgs(row.variant, promptFor(row.scenario, row.variant, ctx.profile), ctx.profile));
    const proc = await runProcess({ ...plan, cwd: project.root, env: sessionEnv(ctx.env), timeoutMs: ctx.timeoutMs });
    return buildRow(row, parseLiveStream(proc.stdout), project.expected);
  } finally { cleanup(project); }
}

// ---------- risultati ----------
function atomicWrite(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function tableMd(rows) {
  const head = ['| block | variante | exact | scarto | costUsd | numTurns | retries |', '|---|---|---|---|---|---|---|'];
  const body = rows.map((r) => `| ${r.block} | ${r.variant} | ${r.exact} | ${r.discard ?? ''} | ${r.costUsd} | ${r.numTurns} | ${r.retries} |`);
  return head.concat(body).join('\n') + '\n';
}

function saveResults(out, results) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  atomicWrite(out, JSON.stringify(results, null, 2) + '\n');
  atomicWrite(path.join(path.dirname(out), 'tabella.md'), tableMd(results.rows));
}

const keyOf = (r) => `${r.block}|${r.variant}`;
const sumCost = (rows) => rows.reduce((t, r) => t + r.costUsd, 0);
const warmupCost = (meta) => (Array.isArray(meta.warmup) ? meta.warmup.reduce((t, w) => t + num(w && w.costUsd), 0) : 0);
const spentOf = (state) => sumCost(state.rows) + warmupCost(state.meta);

// ---------- controllo dei risultati ----------
const META_TYPES = { runId: 'string', model: 'string', seed: 'number', planned: 'number', budgetUsd: 'number', spentUsd: 'number', startedAt: 'string', claudeVersion: 'string' };

function schemaReasons(res) {
  if (!res || typeof res !== 'object' || !res.meta || !Array.isArray(res.rows)) return ['schema: meta o rows mancanti'];
  const out = Object.entries(META_TYPES).filter(([k, t]) => typeof res.meta[k] !== t).map(([k]) => `schema: meta.${k} non valido`);
  for (const k of ['live', 'stub', 'stoppedForBudget']) if (typeof res.meta[k] !== 'boolean') out.push(`schema: meta.${k} non valido`);
  return out;
}

const DISCARDS = [null, 'guardia-init', 'processo'];
const labelOf = (r) => `${r && r.block}|${r && r.variant}`;

function costReasons(r) {
  return isNum(r.costUsd) && r.costUsd >= 0 ? [] : [`riga ${labelOf(r)}: costUsd non valido`];
}

function discardReasons(r) {
  return DISCARDS.includes(r.discard) ? [] : [`riga ${labelOf(r)}: discard non ammesso`];
}

function exactReasons(r, plannedRow, meta) {
  if (typeof r.exact !== 'boolean') return [`riga ${labelOf(r)}: exact non valido`];
  if (r.exact && r.answer === null) return [`riga ${labelOf(r)}: exact true con answer null`];
  if (r.discard !== null || !plannedRow) return [];
  const target = meta.suite === 'reali' ? r.expected : oracleFor(r.scenario, meta.seed, plannedRow.size);
  const expected = sameJson(r.answer, target);
  return r.exact === expected ? [] : [`riga ${labelOf(r)}: exact incoerente con l'oracolo`];
}

function rowReasons(r, planned, meta) {
  if (!r || (r.variant !== 'A' && r.variant !== 'C')) return [`riga ${labelOf(r)}: variante non valida`];
  const plannedRow = planned.get(keyOf(r));
  const stray = plannedRow ? [] : [`riga ${labelOf(r)}: estranea al piano`];
  return [...stray, ...costReasons(r), ...discardReasons(r), ...exactReasons(r, plannedRow, meta)];
}

function duplicateReasons(rows) {
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    if (seen.has(keyOf(r))) out.push(`riga ${keyOf(r)}: duplicata`);
    seen.add(keyOf(r));
  }
  return out;
}

function totalsReasons(res) {
  const { meta, rows } = res;
  const out = [];
  if (meta.live !== true || meta.stub !== false) out.push('meta: live deve essere true e stub false');
  const complete = rows.length === meta.planned || (meta.stoppedForBudget === true && meta.spentUsd >= meta.budgetUsd);
  if (!complete) out.push('righe mancanti senza arresto per budget');
  if (Math.abs(sumCost(rows.filter((r) => isNum(r.costUsd))) + warmupCost(meta) - meta.spentUsd) > 1e-9) out.push('spentUsd diverso dalla somma dei costUsd');
  const valid = rows.filter((r) => r.discard === null);
  for (const v of ['A', 'C']) if (!valid.some((r) => r.variant === v)) out.push(`nessuna riga valida per la variante ${v}`);
  return out;
}

function expectedReasons(res) {
  if (res.meta.suite !== 'reali') return [];
  const byCase = new Map();
  for (const r of res.rows) {
    const set = byCase.get(r.scenario) || new Set();
    set.add(r.expected === undefined ? 'assente' : JSON.stringify(canon(r.expected)));
    byCase.set(r.scenario, set);
  }
  return [...byCase].filter(([, set]) => set.size !== 1 || set.has('assente')).map(([id]) => `caso ${id}: expected assente o non uniforme`);
}

const repsValid = (n) => Number.isInteger(n) && n >= REPS_MIN && n <= REPS_MAX;

function warmupReasons(meta) {
  const w = meta.warmup;
  const names = Array.isArray(w) ? w.map((x) => x && x.variant).join('') : '';
  if (names !== 'AC') return ['warmup: servono esattamente A e C'];
  return w.every((x) => isNum(x.costUsd) && x.costUsd >= 0) ? [] : ['warmup: costUsd non valido'];
}

function profileReasons(meta) {
  if (meta.profile === undefined) return [];
  const out = PROFILES.includes(meta.profile) ? [] : ['meta.profile non valido'];
  if (!repsValid(meta.reps)) out.push('meta.reps non valido');
  else if (planLive(meta.seed, meta.suite || 'sintetici', meta.reps, meta.cases).length !== meta.planned) out.push('planned diverso dal piano');
  return [...out, ...warmupReasons(meta)];
}

// meta.cases ammesso solo con profilo e se valido.
function metaCasesReasons(meta) {
  if (meta.cases === undefined) return [];
  if (meta.profile === undefined) return ['meta.cases richiede meta.profile'];
  const why = casesReason(meta.cases, meta.suite || 'sintetici');
  return why ? [`meta.${why}`] : [];
}

function checkResults(res) {
  const bad = schemaReasons(res);
  if (bad.length) return { ok: false, reasons: bad };
  const caseBad = metaCasesReasons(res.meta);
  if (caseBad.length) return { ok: false, reasons: caseBad };
  const reps = res.meta.profile !== undefined && repsValid(res.meta.reps) ? res.meta.reps : 3;
  const planned = new Map(planLive(res.meta.seed, res.meta.suite || 'sintetici', reps, res.meta.cases).map((r) => [keyOf(r), r]));
  const reasons = [...profileReasons(res.meta), ...duplicateReasons(res.rows), ...expectedReasons(res),...res.rows.flatMap((r) => rowReasons(r, planned, res.meta)), ...totalsReasons(res)];
  return { ok: reasons.length === 0, reasons };
}

// ---------- sintesi ----------
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const orND = (v, reason, f) => (v === null || v === undefined ? `n/d (${reason})` : f(v));
const plain = (v, f) => (v === null || v === undefined ? 'n/d' : f(v));

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function variantLine(v, s) {
  if (!s) return `- variante ${v}: accuratezza n/d (nessun-dato), costo per successo n/d (nessun-dato) USD, p95 costo n/d`;
  return `- variante ${v}: accuratezza ${orND(s.accuracy, s.accuracyReason, pct)}, costo per successo ${orND(s.costPerSuccess, s.costPerSuccessReason, (x) => x.toFixed(4))} USD, p95 costo ${plain(s.p95Cost, (x) => x.toFixed(4))}`;
}

function savingsLine(c) {
  if (!c) return '- risparmio C su costUsd (metrics-v3): n/d (nessun-dato), IC95 [n/d, n/d], p95 ratio n/d';
  return `- risparmio C su costUsd (metrics-v3): ${orND(c.savings, c.savingsReason, pct)}, IC95 [${plain(c.ciLower, pct)}, ${plain(c.ciUpper, pct)}], p95 ratio ${plain(c.p95Ratio, (x) => x.toFixed(2))}`;
}

function medianLine(valid) {
  const of = (v) => valid.filter((r) => r.variant === v && isNum(r.modelEquivalent)).map((r) => r.modelEquivalent);
  const a = of('A'), c = of('C');
  let value = '';
  if (!a.length || !c.length) value = 'n/d (dati-mancanti)';
  else if (median(a) === 0) value = 'n/d (mediana-A-nulla)';
  else value = pct(1 - median(c) / median(a));
  return `- risparmio C su modelEquivalent (mediane): ${value}`;
}

function scenarioLine(s, valid) {
  const of = (v) => valid.filter((r) => r.scenario === s && r.variant === v);
  const sum = (rs, f) => rs.reduce((t, r) => t + r.ptcRun[f], 0);
  const a = of('A'), c = of('C');
  return `- ${s}: A ${a.filter((r) => r.exact).length}/${a.length}, C ${c.filter((r) => r.exact).length}/${c.length}, ricette ${sum(c, 'recipe')}, piani liberi ${sum(c, 'freePlan')}`;
}

function costMedianLine(id, valid) {
  const of = (v) => valid.filter((r) => r.scenario === id && r.variant === v && isNum(r.costUsd)).map((r) => r.costUsd);
  const fmt = (xs) => (xs.length ? median(xs).toFixed(4) : 'n/d');
  return `- ${id} mediana costUsd: A ${fmt(of('A'))}, C ${fmt(of('C'))}`;
}

function profileLines(meta, valid) {
  if (meta.profile === undefined) return [];
  const head = `- profilo: ${meta.profile}, reps ${meta.reps}, warm-up scartati ${Array.isArray(meta.warmup) ? meta.warmup.length : 0}`;
  return [head, ...casesOf(meta).map((id) => costMedianLine(id, valid))];
}

function summaryLines(results) {
  const { meta, rows } = results;
  const valid = rows.filter((r) => r.discard === null);
  const records = valid.map((r) => ({ block: r.block, scenario: r.scenario, variant: r.variant, exact: r.exact, costUsd: r.costUsd, retries: r.retries }));
  const opts = { seed: meta.seed };
  const rep = metrics.report(records, opts);
  const decision = metrics.decisionTable(records, opts).C;
  return [
    `- righe pianificate: ${meta.planned}`, `- righe eseguite: ${rows.length}`, `- righe valide: ${valid.length}`,
    `- spesa costUsd: ${meta.spentUsd.toFixed(4)} USD`,
    variantLine('A', rep.A), variantLine('C', rep.C), savingsLine(rep.C), medianLine(valid),
    `- decisione C (metrics-v3): ${decision ?? metrics.DECISIONS.OPT_IN}`,
    ...casesOf(meta).map((s) => scenarioLine(s, valid)),
    ...profileLines(meta, valid),
  ];
}

// ---------- CLI ----------
const VALUE_FLAGS = ['out', 'budget-usd', 'seed', 'in', 'suite', 'profile', 'reps', 'cases'];

function parseArgs(argv) {
  const flags = {};
  for (let i = 1; i < argv.length; i++) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (name === 'resume') flags.resume = true;
    else if (VALUE_FLAGS.includes(name) && i + 1 < argv.length) flags[name] = argv[++i];
    else return null;
  }
  return flags;
}

function budgetOf(raw) {
  const n = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(n) && n > 0 && n <= MAX_BUDGET ? n : null;
}

function guardError(flags, env) {
  if (env.PTC_BENCH_V3_LIVE !== '1') return 'serve PTC_BENCH_V3_LIVE=1';
  if (budgetOf(flags['budget-usd']) === null) return `--budget-usd deve essere un numero in (0, ${MAX_BUDGET}]`;
  if (!flags.out) return '--out obbligatorio';
  return suiteSeedError(flags) || profileError(flags) || casesError(flags);
}

const parseCases = (raw) => raw.split(',');

function casesError(flags) {
  if (flags.cases === undefined) return null;
  if (flags.profile === undefined) return '--cases richiede --profile';
  const why = casesReason(parseCases(flags.cases), flags.suite || 'sintetici');
  return why ? `--${why}` : null;
}

function profileError(flags) {
  if (flags.profile !== undefined && !PROFILES.includes(flags.profile)) return '--profile deve essere lettura o bash';
  if (flags.reps === undefined) return null;
  if (flags.profile === undefined) return '--reps richiede --profile';
  return flags.reps !== '' && repsValid(Number(flags.reps)) ? null : `--reps deve essere un intero tra ${REPS_MIN} e ${REPS_MAX}`;
}

function suiteSeedError(flags) {
  if (flags.suite !== undefined && !Object.hasOwn(SUITES, flags.suite)) return '--suite deve essere sintetici o reali';
  const seed = flags.seed === undefined ? DEFAULT_SEED : Number(flags.seed);
  return flags.seed !== undefined && (flags.seed === '' || !Number.isFinite(seed)) ? '--seed non valido' : null;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

async function claudeVersion(ctx) {
  const plan = spawnPlan(ctx.claude, ['--version']);
  const r = await runProcess({ ...plan, cwd: REPO, env: sessionEnv(ctx.env), timeoutMs: 30000 });
  return r.code === 0 && r.stdout.trim() ? r.stdout.trim().split('\n')[0] : 'sconosciuta';
}

const pick = (v, d) => v || d;
const nowIso = () => new Date().toISOString();
const stderrLog = (m) => process.stderr.write(`${m}\n`);

function makeCtx(over) {
  const o = pick(over, {});
  const env = pick(o.env, process.env);
  return {
    env, install: pick(o.install, defaultInstall), tmpRoot: pick(o.tmpRoot, os.tmpdir()), timeoutMs: pick(o.timeoutMs, SESSION_TIMEOUT_MS),
    claude: pick(env.PTC_BENCH_CLAUDE, 'claude'), stub: Boolean(pick(env.PTC_BENCH_CLAUDE, o.install)),
    now: pick(o.now, nowIso), log: pick(o.log, stderrLog), copy: o.copy,
  };
}

async function initialState(flags, ctx) {
  const prev = flags.resume && fs.existsSync(flags.out) ? readJson(flags.out) : null;
  const budget = budgetOf(flags['budget-usd']);
  if (prev && prev.meta && Array.isArray(prev.rows)) return { ...prev, meta: { ...prev.meta, budgetUsd: budget, stoppedForBudget: false, live: true, stub: ctx.stub } };
  return { meta: await newMeta(flags, ctx, budget), rows: [] };
}

function profileMeta(flags) {
  if (flags.profile === undefined) return {};
  return {
    profile: flags.profile, reps: flags.reps === undefined ? 3 : Number(flags.reps),
    ...(flags.cases === undefined ? {} : { cases: parseCases(flags.cases) }),
  };
}

async function newMeta(flags, ctx, budget) {
  const seed = flags.seed === undefined ? DEFAULT_SEED : Number(flags.seed);
  const suite = flags.suite || 'sintetici';
  const prof = profileMeta(flags);
  return {
    runId: suiteOf(suite).runId, live: true, stub: ctx.stub, model: MODEL, seed, planned: planLive(seed, suite, prof.reps, prof.cases).length, budgetUsd: budget,
    spentUsd: 0, stoppedForBudget: false, startedAt: ctx.now(), claudeVersion: await claudeVersion(ctx),
    ...(suite === 'reali' ? { suite } : {}), ...prof,
  };
}

// Sessione di riscaldamento per variante (A poi C) sul primo caso: scartata dalle righe, costo in meta.warmup.
async function runWarmup(state, ctx) {
  const s = suiteOf(ctx.suite);
  const warmup = [];
  const first = casesOf(state.meta)[0];
  for (const variant of ['A', 'C']) {
    const row = { block: 0, scenario: first, size: s.sizes[first], variant, seed: state.meta.seed };
    const r = await runRow(row, ctx);
    warmup.push({ variant, costUsd: r.costUsd, exact: r.exact, discard: r.discard });
  }
  state.meta.warmup = warmup;
}

async function executeRun(flags, ctx) {
  const state = await initialState(flags, ctx);
  const done = new Set(state.rows.map(keyOf));
  ctx.suite = state.meta.suite || 'sintetici';
  ctx.profile = state.meta.profile;
  if (ctx.profile && !state.meta.warmup) {
    await runWarmup(state, ctx);
    state.meta.spentUsd = spentOf(state);
    saveResults(flags.out, state);
  }
  state.meta.spentUsd = spentOf(state);
  for (const row of planLive(state.meta.seed, ctx.suite, state.meta.reps, state.meta.cases).filter((r) => !done.has(keyOf(r)))) {
    if (state.meta.spentUsd >= state.meta.budgetUsd) { state.meta.stoppedForBudget = true; break; }
    state.rows.push(await runRow(row, ctx));
    state.meta.spentUsd = spentOf(state);
    saveResults(flags.out, state);
  }
  saveResults(flags.out, state);
  return 0;
}

function runCheck(flags, ctx) {
  const res = flags.in ? readJson(flags.in) : null;
  const verdict = checkResults(res);
  for (const r of verdict.reasons) ctx.log(r);
  return verdict.ok ? 0 : 1;
}

async function runLive(argv, over) {
  const ctx = makeCtx(over);
  const flags = parseArgs(argv);
  const usage = flags === null ? 'argomenti non validi' : null;
  if (usage) { ctx.log(usage); return 2; }
  if (argv[0] === 'check-results') return runCheck(flags, ctx);
  const err = argv[0] === 'run' ? guardError(flags, ctx.env) : 'comando sconosciuto';
  if (err) { ctx.log(`live-v3: ${err}`); return 2; }
  return executeRun(flags, ctx);
}

if (require.main === module) runLive(process.argv.slice(2)).then((code) => { process.exitCode = code; });

module.exports = { planLive, promptFor, claudeArgs, parseLiveStream, classifyPtc, checkInit, scoreAnswer, sessionEnv, checkResults, summaryLines, runLive, runProcess, spawnPlan, usageFields, setupProject, installEnv, atomicWrite, openPtcForBudget, defaultInstall, cleanup };
