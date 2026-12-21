#!/usr/bin/env node
'use strict';
// Benchmark A/B della PTC locale (schema 2): sessioni `claude -p` reali con il server MCP "ptc" attivo (on),
// disattivato (off) o libero (on-free). Solo libreria standard e moduli del kit.
// Contratto: .icm/ptc-bench-v2/01_script/CONTEXT.md e .icm/ptc-bench-v2/input/protocollo-misura.md.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const scen = require('./scenarios-v3.cjs');
const metricsV3 = require('./metrics-v3.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const W_CREATE = 1.25, W_READ = 0.1;
const SESSION_GAP_MS = 300000;
const CELLS = ['overhead', 'overhead-delega', 'k1', 'k3', 'k5', 'k10', 'k20', 'k50'];
const DELEGATE_TOOLS = ['Agent', 'Task'];
const WRITE_TOOLS = ['Write', 'Edit', 'NotebookEdit'];
const BASE_TOOLS = ['Read', 'Grep', 'Glob', 'Bash'];
const PTC_TOOL = 'mcp__ptc__ptc_run';
const WORDS = ['alfa', 'bravo', 'cedro', 'delta', 'eco', 'fiore', 'greto', 'icona', 'lago', 'miele', 'nodo', 'orto'];
const START = '<!-- ptc-bench:start -->';
const END = '<!-- ptc-bench:end -->';
const NOTE_COSTO = 'costUsd con abbonamento = equivalente a listino, non addebito';

class UsageError extends Error {}
class GuardError extends Error {}

// ---------- argomenti ----------
const DEFAULTS = { 'run-timeout-ms': 90000, 'deadline-ms': 540000 };
const VALUE_FLAGS = ['cell', 'reps', 'out', 'model', 'run-timeout-ms', 'deadline-ms', 'max-attempts', 'in', 'arms', 'warmup', 'resume-from'];

function collectFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const name = a.startsWith('--') ? a.slice(2) : null;
    if (name === 'acceptance') { flags.acceptance = true; continue; }
    if (!VALUE_FLAGS.includes(name)) throw new UsageError(`argomento non valido: ${a}`);
    if (i + 1 >= argv.length) throw new UsageError(`${a} richiede un valore`);
    const value = argv[++i];
    if (name === 'in') (flags.in = flags.in || []).push(value);
    else flags[name] = value;
  }
  return flags;
}

function intFlag(flags, name, fallback, min) {
  const raw = flags[name];
  if (raw === undefined) {
    if (fallback === undefined) throw new UsageError(`--${name} obbligatorio`);
    return fallback;
  }
  const n = Number(raw);
  if (raw === '' || !Number.isInteger(n) || n < min) throw new UsageError(`--${name} deve essere un intero >= ${min}`);
  return n;
}

function parseArms(raw, cell) {
  const value = raw === undefined ? 'on,off' : raw;
  if (value !== 'on,off' && value !== 'on-free') throw new UsageError(`--arms non valido: ${value} (ammessi: on,off | on-free)`);
  if (value === 'on-free' && !/^k\d+$/.test(cell)) throw new UsageError('--arms on-free vale solo per le celle k*');
  return value.split(',');
}

function parseBenchArgs(argv) {
  const flags = collectFlags(argv);
  if (!CELLS.includes(flags.cell)) throw new UsageError(`cella sconosciuta: ${flags.cell}. Valide: ${CELLS.join(', ')}`);
  if (!flags.out) throw new UsageError('--out obbligatorio');
  const reps = intFlag(flags, 'reps', undefined, 1);
  const opts = {
    cell: flags.cell, reps, out: path.resolve(flags.out), model: flags.model || null,
    arms: parseArms(flags.arms, flags.cell), acceptance: flags.acceptance === true,
    warmup: intFlag(flags, 'warmup', 1, 0),
    runTimeoutMs: intFlag(flags, 'run-timeout-ms', DEFAULTS['run-timeout-ms'], 1),
    deadlineMs: intFlag(flags, 'deadline-ms', DEFAULTS['deadline-ms'], 1),
    maxAttempts: intFlag(flags, 'max-attempts', reps + 3, 1),
    resumeFrom: flags['resume-from'] ? path.resolve(flags['resume-from']) : null,
  };
  checkAcceptanceArgs(opts);
  return opts;
}

function checkAcceptanceArgs(o) {
  if (!o.acceptance) return;
  const ok = /^k\d+$/.test(o.cell) && o.arms.join(',') === 'on,off' && o.warmup === 0 && o.reps === 1;
  if (!ok) throw new UsageError('--acceptance richiede --cell k*, --arms on,off, --warmup 0, --reps 1');
}

function parseReportArgs(argv) {
  const flags = collectFlags(argv);
  if (!flags.in || !flags.out) throw new UsageError('uso: report --in <results.json> [--in ...] --out <file.md>');
  return { inputs: flags.in.map((p) => path.resolve(p)), out: path.resolve(flags.out) };
}

// ---------- fixture, risposta attesa, prompt ----------
const kOf = (cell) => (/^k\d+$/.test(cell) ? Number(cell.slice(1)) : null);
const pad = (i) => String(i).padStart(2, '0');
const fixtureK = (cell) => kOf(cell) ?? (cell === 'overhead-delega' ? 5 : 0);

function nextSeed(s) { return (Math.imul(s, 1103515245) + 12345) >>> 0; }

function bodyLine(j, n, word) {
  const base = [`Voce ${j + 1}: ${word} completata`, `Voce ${j + 1}: TODO per ${word}`, `Voce ${j + 1}: TODO e TODO per ${word}`][n];
  return base + (j === 0 ? ' (todo)' : j === 1 ? ' (Todo)' : '');
}

function buildDoc(i, k, rnd) {
  const word = WORDS[rnd(WORDS.length)];
  const len = 6 + rnd(10);
  const dbl = k >= 3 && i === 2;
  const t = Math.max(rnd(7), dbl ? 1 : 0);
  const lines = Array.from({ length: len }, (_, j) => bodyLine(j, j >= t ? 0 : (dbl && j === 0 ? 2 : 1), word));
  return { name: `doc-${pad(i)}.md`, title: `# Documento ${pad(i)}: ${word}`, lines, count: t };
}

function buildDocs(k) {
  let seed = 20240601 + k * 7919;
  const rnd = (n) => { seed = nextSeed(seed); return (seed >>> 8) % n; };
  return Array.from({ length: k }, (_, i) => buildDoc(i + 1, k, rnd));
}

function fixtureFor(k) {
  const files = {};
  for (const d of buildDocs(k)) files[`docs/${d.name}`] = [d.title, ...d.lines].join('\n') + '\n';
  if (k > 0) for (let n = 1; n <= 5; n++) files[`notes/note-${n}.md`] = `# Nota ${n}\nTODO da gestire ${n}\n`;
  return files;
}

const stripHash = (t) => String(t).replace(/^#\s+/, '');

function expectedAnswer(k) {
  const docs = buildDocs(k).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
  const rows = docs.map((d) => (k >= 50 ? `${d.name} | ${d.count}` : `${d.name} | ${stripHash(d.title)} | ${d.count}`));
  return [...rows, `TOTALE: ${docs.reduce((s, d) => s + d.count, 0)}`].join('\n');
}

const PHRASES = {
  on: 'Per fan-out o aggregazioni su piu letture usa mcp__ptc__ptc_run.',
  off: 'Usa Read/Grep/Glob/Bash; non usare strumenti mcp__ptc__.',
  'on-free': '',
};

function basePrompt(k) {
  const what = k >= 50 ? 'nome file e numero di righe' : 'nome file, titolo (riga che inizia con "# ") e numero di righe';
  const fmtLine = k >= 50 ? '`doc-NN.md | <n>`' : '`doc-NN.md | <titolo> | <n>`';
  return `Per ciascun file docs/*.md riporta: ${what} che contengono la stringa esatta "TODO" (maiuscolo). Ordina per conteggio decrescente, a parita per nome file crescente. Ultima riga: "TOTALE: <somma>". Formato riga: ${fmtLine}. Non delegare. Non modificare file.`
    .replace('riporta: nome file e numero di righe che', 'riporta: nome file e numero di righe che');
}

function delegaPrompt(arm) {
  const brief = [
    'OBIETTIVO: ' + basePrompt(5).replace(' Non delegare.', ''),
    'INPUT: INPUT_FILES: ["docs"]',
    'ECC_QUERY: count todo lines markdown',
    'ECC_TOOLS: []',
    'FSR_SKIP: benchmark',
    'FATTI: i file sono in docs/*.md',
    `VINCOLI: ROUTING: ricerca. ${PHRASES[arm]}`.trim(),
    'USCITA: le righe richieste e TOTALE',
    'VERIFICA: i conteggi tornano con la somma',
  ].join('\n');
  return `Delega questo compito all'agent ricerca-haiku tramite lo strumento Agent/Task, con questo brief a sei sezioni (OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA), poi riporta esattamente la risposta del subagent, senza altro testo.\n\n${brief}`;
}

function promptFor(cell, arm) {
  if (cell === 'overhead') return 'Rispondi solo OK';
  if (cell === 'overhead-delega') return delegaPrompt(arm);
  const phrase = PHRASES[arm];
  return phrase ? `${basePrompt(kOf(cell))} ${phrase}` : basePrompt(kOf(cell));
}

// ---------- processi ----------
function findOnPath(names, env) {
  const dirs = String(env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  for (const name of names) for (const d of dirs) if (fs.existsSync(path.join(d, name))) return path.join(d, name);
  return null;
}

function claudeTarget(env) {
  if (env.PTC_BENCH_CLAUDE) return env.PTC_BENCH_CLAUDE;
  return (process.platform === 'win32' && findOnPath(['claude.exe', 'claude.cmd'], env)) || 'claude';
}

function quoteCmd(arg) {
  if (/["%^&|<>\r\n]/.test(arg)) throw new Error('argomento non passabile in sicurezza a un .cmd: usare claude.exe o PTC_BENCH_CLAUDE');
  return `"${arg}"`;
}

function spawnPlan(target, args, env) {
  if (/\.(c|m)?js$/.test(target)) return { file: process.execPath, args: [target, ...args], opts: {} };
  if (/\.(cmd|bat)$/i.test(target)) {
    const line = [target, ...args].map(quoteCmd).join(' ');
    return { file: env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `"${line}"`], opts: { windowsVerbatimArguments: true } };
  }
  return { file: target, args, opts: {} };
}

function runProcess({ file, args, opts = {}, cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    let out = '', err = '', timedOut = false, done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve({ stdout: out, stderr: err, timedOut, ...r }); } };
    const child = spawn(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...opts });
    const timer = timeoutMs ? setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs) : null;
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => finish({ code: -1, stderr: String(e.message) }));
    child.on('close', (code) => finish({ code }));
  });
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
}

// ---------- progetto temporaneo ----------
function armEnv(base, arm, cfg) {
  const env = { ...base, CLAUDE_CONFIG_DIR: cfg };
  delete env.CARONTE_PTC_MCP;
  if (arm === 'off') env.CARONTE_PTC_MCP = 'off';
  return env;
}

function fakeInstall(root, off) {
  // Iniezione per i test (PTC_BENCH_FAKE_INSTALL=1): niente install reale, solo .mcp.json con o senza "ptc".
  const servers = off ? {} : { ptc: { command: 'node', args: ['ptc-mcp-server.cjs'] } };
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: servers }, null, 2) + '\n');
}

async function installKit(root, arm, cfg, ctx) {
  if (ctx.env.PTC_BENCH_FAKE_INSTALL === '1') return fakeInstall(root, arm === 'off');
  const code = 'require(process.argv[1]).install(process.argv[2], false, null, true)';
  const r = await runProcess({ file: process.execPath, args: ['-e', code, path.join(REPO, 'install.cjs'), root], cwd: root, env: armEnv(ctx.env, arm, cfg), timeoutMs: 300000 });
  if (r.code !== 0) throw new Error(`installazione fallita (${arm}): ${r.stderr.trim().slice(0, 500)}`);
}

function writeFixtures(root, cell) {
  for (const [rel, content] of Object.entries(fixtureFor(fixtureK(cell)))) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

async function setupProject(cell, arm, ctx) {
  const root = fs.mkdtempSync(path.join(ctx.tmpRoot, `ptc-bench-${arm}-`));
  const cfg = fs.mkdtempSync(path.join(ctx.tmpRoot, 'ptc-bench-cfg-'));
  const project = { root, cfg };
  ctx.projects.push(project);
  writeFixtures(root, cell);
  git(root, ['init', '-q']);
  await installKit(root, arm, cfg, ctx);
  git(root, ['add', '-A']);
  git(root, ['-c', 'user.name=ptc-bench', '-c', 'user.email=ptc-bench@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'baseline']);
  return project;
}

function resetProject(project) {
  git(project.root, ['checkout', '--', '.']);
  git(project.root, ['clean', '-fdxq']);
}

function cleanupProjects(ctx) {
  for (const p of ctx.projects) {
    fs.rmSync(p.root, { recursive: true, force: true });
    fs.rmSync(p.cfg, { recursive: true, force: true });
  }
  ctx.projects.length = 0;
}

// ---------- stream ----------
function parseStream(text) {
  const info = { tools: null, mcpServers: null, toolUses: {}, subToolUses: {}, result: null, ptcIds: {}, ptcResults: [] };
  for (const line of String(text).split('\n')) {
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    applyMessage(info, m);
  }
  return info;
}

const arrOr = (v) => (Array.isArray(v) ? v : []);

function applyInit(info, m) {
  info.tools = arrOr(m.tools);
  info.mcpServers = arrOr(m.mcp_servers);
}

function applyMessage(info, m) {
  if (!m || typeof m !== 'object') return;
  if (m.type === 'system' && m.subtype === 'init') applyInit(info, m);
  else if (m.type === 'assistant') addToolUses(info, m.parent_tool_use_id ? info.subToolUses : info.toolUses, m);
  else if (m.type === 'user') addToolResults(info, m);
  else if (m.type === 'result') info.result = m;
}

const contentOf = (m) => (m.message && Array.isArray(m.message.content) ? m.message.content : []);

function addToolUses(info, target, m) {
  for (const b of contentOf(m)) {
    if (!b || b.type !== 'tool_use') continue;
    target[b.name] = (target[b.name] || 0) + 1;
    if (b.name === PTC_TOOL && b.id) info.ptcIds[b.id] = true;
  }
}

function addToolResults(info, m) {
  for (const b of contentOf(m)) {
    if (b && b.type === 'tool_result' && b.tool_use_id) info.ptcResults.push({ id: b.tool_use_id, isError: b.is_error === true, text: resultText(b.content) });
  }
}

function resultText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => (c && typeof c.text === 'string' ? c.text : '')).join('\n');
}

const E_CODE = /\bE_[A-Z_]+\b/;

// Statistiche d'uso della PTC: chiamate, errori dei tool_result di ptc_run, ToolSearch, tool di base.
function ptcStats(info) {
  const top = info.toolUses || {};
  const ids = info.ptcIds || {};
  const errors = (info.ptcResults || []).filter((r) => ids[r.id] && (r.isError || E_CODE.test(r.text))).length;
  const baseTools = sumNames(top, [...BASE_TOOLS, 'PowerShell']);
  return { ptcCalls: top[PTC_TOOL] || 0, ptcErrors: errors, toolSearch: top.ToolSearch || 0, baseTools, soloPtc: baseTools === 0 };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const sumNames = (map, names) => names.reduce((t, n) => t + (map[n] || 0), 0);

function countTools(map) {
  const m = map || {};
  const keys = Object.keys(m);
  return {
    ptc: m[PTC_TOOL] || 0,
    mcp: keys.filter((n) => n.startsWith('mcp__ptc__')).reduce((t, n) => t + m[n], 0),
    base: sumNames(m, BASE_TOOLS),
    agent: sumNames(m, DELEGATE_TOOLS),
    write: sumNames(m, WRITE_TOOLS),
    total: keys.reduce((t, n) => t + m[n], 0),
  };
}

// ---------- metriche ----------
const round4 = (v) => Math.round(v * 10000) / 10000;

function usageOne(mu, withOutput) {
  const base = (mu.inputTokens || 0) + W_CREATE * (mu.cacheCreationInputTokens || 0) + W_READ * (mu.cacheReadInputTokens || 0);
  return withOutput ? base + (mu.outputTokens || 0) : base;
}

function usageTotal(modelUsage, withOutput) {
  if (!modelUsage || typeof modelUsage !== 'object') return 0;
  return round4(Object.values(modelUsage).reduce((t, mu) => t + usageOne(mu, withOutput), 0));
}

const modelEquivalent = (mu) => usageTotal(mu, true);
const inputEquivalent = (mu) => usageTotal(mu, false);

// ---------- conformita e validazione ----------
const res = (conforme, verifiable, adopted) => ({ conforme, conformanceVerifiable: verifiable, ptcAdopted: adopted });

function armRule(arm, c) {
  return arm === 'on' ? c.ptc >= 1 : c.mcp === 0;
}

function delegaConformance(arm, top, sub) {
  const adopted = sub.ptc >= 1;
  if (top.agent === 0) return res(false, true, adopted);
  if (sub.total === 0) return res(null, false, adopted);
  return res(armRule(arm, sub), true, adopted);
}

function conformance(cell, arm, info) {
  const top = countTools(info.toolUses), sub = countTools(info.subToolUses);
  if (cell === 'overhead-delega') return delegaConformance(arm, top, sub);
  const adopted = top.ptc >= 1;
  if (kOf(cell) !== null && top.agent > 0) return res(false, true, adopted);
  if (cell === 'overhead') return res(top.total === 0, true, adopted);
  if (arm === 'on-free') return res(true, true, adopted);
  return res(armRule(arm, top), true, adopted);
}

const normLines = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('```'));

const isAnswerLine = (l) => /^doc-\d+\.md\s*\|/.test(l) || l.startsWith('TOTALE:');

// Solo righe dati e TOTALE; la prosa e ignorata, piu righe TOTALE sono rifiutate.
function answerLines(text) {
  const got = normLines(text).filter(isAnswerLine).map((l) => l.replace(/^([^|]+\|\s*)#\s+/, '$1'));
  return got.filter((l) => l.startsWith('TOTALE:')).length > 1 ? null : got;
}

function answerOk(cell, text) {
  if (cell === 'overhead') return normLines(text).join('').replace(/\s/g, '') === 'OK';
  const want = normLines(expectedAnswer(fixtureK(cell)));
  const got = answerLines(text);
  return got !== null && want.length === got.length && want.every((l, i) => l === got[i]);
}

function execReason(proc, info) {
  if (proc.timedOut) return 'timeout';
  if (proc.code !== 0) return `exit-${proc.code}`;
  if (!info.result) return 'senza-risultato';
  return info.result.is_error ? 'errore' : null;
}

function toolReason(cell, info) {
  const top = countTools(info.toolUses), sub = countTools(info.subToolUses);
  if (kOf(cell) !== null && top.agent > 0) return 'delega';
  return top.write + sub.write > 0 ? 'scrittura' : null;
}

// Ordine: esecuzione, usage, delega, scrittura, non-conforme, risposta.
function invalidReason(cell, arm, proc, info) {
  const early = execReason(proc, info);
  if (early) return early;
  if (!(modelEquivalent(info.result.modelUsage) > 0)) return 'usage';
  const tool = toolReason(cell, info);
  if (tool) return tool;
  if (conformance(cell, arm, info).conforme === false) return 'non-conforme';
  return answerOk(cell, info.result.result) ? null : 'risposta';
}

// Un run vale per il costo solo se non ha alcun motivo di scarto.
const validCost = (run) => run.reason === null && run.conforme !== false && run.answerOk === true && run.modelEquivalent > 0;

function accuracyInferior(cOn, nOn, cOff, nOff) {
  return cOff * nOn - cOn * nOff > nOff;
}

function checkGuard(arm, info) {
  return info.tools === null ? null : guardReason(arm, info);
}

function guardReason(arm, info) {
  const hasTool = info.tools.includes(PTC_TOOL);
  const hasServer = (info.mcpServers || []).some((s) => s && s.name === 'ptc');
  const anyPtc = info.tools.some((t) => t.startsWith('mcp__ptc__')) || hasServer;
  if (arm === 'off') return anyPtc ? 'braccio off: presenti tool o server ptc (configurazione non valida)' : null;
  if (!hasTool) return `braccio ${arm}: manca il tool ${PTC_TOOL} (configurazione non valida)`;
  return hasServer ? null : `braccio ${arm}: manca il server ptc (configurazione non valida)`;
}

function buildRun(base, cell, proc, info, nowIso) {
  const r = info.result || {};
  const conf = conformance(cell, base.arm, info);
  const reason = invalidReason(cell, base.arm, proc, info);
  const ok = info.result ? answerOk(cell, info.result.result) : false;
  const run = {
    ...base, reason, answerOk: ok, ...ptcStats(info),
    conforme: conf.conforme, conformanceVerifiable: conf.conformanceVerifiable, ptcAdopted: conf.ptcAdopted,
    modelEquivalent: modelEquivalent(r.modelUsage), inputEquivalent: inputEquivalent(r.modelUsage),
    costUsd: isNum(r.total_cost_usd) ? r.total_cost_usd : null,
    numTurns: isNum(r.num_turns) ? r.num_turns : null,
    toolUses: info.toolUses, subToolUses: info.subToolUses, modelUsage: r.modelUsage || null, endedAt: nowIso,
  };
  return { ...run, validCost: validCost(run) };
}

// ---------- sessione ----------
function claudeArgs(prompt, model) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose'];
  if (model) args.push('--model', model);
  return args.concat(['--max-turns', '12', '--max-budget-usd', '1']);
}

function sessionEnv(base) {
  const env = { ...base };
  delete env.CARONTE_PTC_MCP;
  delete env.CLAUDE_CONFIG_DIR;
  const fsr = path.join(REPO, '.caronte', '.fsr');
  if (fs.existsSync(fsr)) { env.CARONTE_SKILL_INDEX = fsr; env.FSR_HOME = fsr; }
  return env;
}

async function runSession(base, prompt, project, opts, ctx) {
  const plan = spawnPlan(claudeTarget(ctx.env), claudeArgs(prompt, opts.model), ctx.env);
  const proc = await runProcess({ ...plan, cwd: project.root, env: sessionEnv(ctx.env), timeoutMs: opts.runTimeoutMs });
  const info = parseStream(proc.stdout);
  const guard = checkGuard(base.arm, info);
  if (guard) throw new GuardError(guard);
  return buildRun(base, opts.cell, proc, info, new Date(ctx.now()).toISOString());
}

async function claudeVersion(ctx) {
  try {
    const plan = spawnPlan(claudeTarget(ctx.env), ['--version'], ctx.env);
    const r = await runProcess({ ...plan, cwd: REPO, env: sessionEnv(ctx.env), timeoutMs: 30000 });
    return r.stdout.trim().split('\n')[0] || 'sconosciuta';
  } catch { return 'sconosciuta'; }
}

function caronteCommit() {
  try { return git(REPO, ['rev-parse', '--short', 'HEAD']).trim(); } catch { return 'sconosciuto'; }
}

// ---------- statistica ----------
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stat(xs) {
  if (xs.length === 0) return { median: null, min: null, max: null };
  return { median: median(xs), min: Math.min(...xs), max: Math.max(...xs) };
}

function midranks2(values) {
  const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(values.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let q = i; q <= j; q++) out[idx[q][1]] = i + j + 2;
    i = j + 1;
  }
  return out;
}

function subsetSums(r2, n1) {
  const dp = Array.from({ length: n1 + 1 }, () => new Map());
  dp[0].set(0, 1);
  for (const x of r2) {
    for (let j = n1; j >= 1; j--) for (const [s, c] of dp[j - 1]) dp[j].set(s + x, (dp[j].get(s + x) || 0) + c);
  }
  return dp[n1];
}

function mannWhitneyP(a, b) {
  if (a.length === 0 || b.length === 0) return null;
  const r2 = midranks2([...a, ...b]);
  const obs = r2.slice(0, a.length).reduce((s, x) => s + x, 0);
  const mean = a.length * (r2.length + 1);
  let total = 0, extreme = 0;
  for (const [s, c] of subsetSums(r2, a.length)) {
    total += c;
    if (Math.abs(s - mean) >= Math.abs(obs - mean)) extreme += c;
  }
  return extreme / total;
}

// on/off: summary di braccio (nValid, median, nCorrect, nConformi, costPerCorrect).
function verdict(on, off) {
  if (on.nValid < 3 || off.nValid < 3) return 'insufficiente';
  if (accuracyInferior(on.nCorrect, on.nConformi, off.nCorrect, off.nConformi)) return 'accuratezza-inferiore';
  const cheaper = on.median * 10 <= off.median * 9 && on.costPerCorrect !== null && off.costPerCorrect !== null && on.costPerCorrect < off.costPerCorrect;
  return cheaper ? 'risparmio' : 'nessun-risparmio';
}

function costPerCorrect(runs) {
  const conformi = runs.filter((r) => r.conforme !== false);
  const correct = conformi.filter((r) => r.answerOk === true).length;
  if (correct === 0) return null;
  return conformi.reduce((t, r) => t + (isNum(r.modelEquivalent) ? r.modelEquivalent : 0), 0) / correct;
}

function deltaOf(on, off) {
  if (on === null || off === null) return { abs: null, pct: null };
  return { abs: on - off, pct: off === 0 ? null : ((on - off) / off) * 100 };
}

const realRuns = (runs, arm) => runs.filter((r) => r.arm === arm && !r.warmup);
const EXEC_REASON = /^(timeout|exit-.*|senza-risultato|errore)$/;
const concluded = (r) => !EXEC_REASON.test(r.reason || '');
const validVals = (runs, arm) => realRuns(runs, arm).filter((r) => r.validCost).map((r) => r.modelEquivalent);
const ratio = (a, b) => (b === 0 ? null : a / b);
const meanOf = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null);

function armCounts(real) {
  const done = real.filter(concluded);
  const conformi = done.filter((r) => r.conforme !== false);
  const nCorrect = conformi.filter((r) => r.answerOk === true).length;
  return { done, conformi, nCorrect };
}

function armSummary(runs, arm) {
  const real = realRuns(runs, arm);
  const { done, conformi, nCorrect } = armCounts(real);
  const valid = real.filter((r) => r.validCost);
  const base = {
    nAttempts: real.length, nConformi: conformi.length, nonConformi: done.length - conformi.length, nCorrect, nValid: valid.length,
    ...stat(valid.map((r) => r.modelEquivalent)),
    accuracy: ratio(nCorrect, conformi.length), adoption: ratio(conformi.length, real.length),
    costPerCorrect: costPerCorrect(done), ptcErrorsMean: meanOf(done.map((r) => r.ptcErrors || 0)),
  };
  if (arm === 'on-free') return { ...base, adopted: done.filter((r) => r.ptcAdopted).length, adoption: ratio(done.filter((r) => r.ptcAdopted).length, done.length) };
  if (arm !== 'on') return base;
  const solo = valid.filter((r) => r.soloPtc);
  return { ...base, nSoloPtc: solo.length, medianSoloPtc: solo.length ? median(solo.map((r) => r.modelEquivalent)) : null };
}

function summarize(runs, arms) {
  const list = arms || ['on', 'off'];
  const out = {};
  for (const arm of list) out[arm] = armSummary(runs, arm);
  if (list.includes('on') && list.includes('off')) {
    out.delta = deltaOf(out.on.median, out.off.median);
    out.p = mannWhitneyP(validVals(runs, 'on'), validVals(runs, 'off'));
    out.verdict = verdict(out.on, out.off);
  }
  return out;
}

// Primo k con risparmio tale che nessun k maggiore abbia accuratezza-inferiore (le celle insufficienti si saltano).
function breakEven(results) {
  const ks = results.filter((r) => r.k !== null && r.k !== undefined && r.summary && r.summary.verdict).sort((a, b) => a.k - b.k);
  for (const r of ks) {
    if (r.summary.verdict !== 'risparmio') continue;
    if (!ks.some((x) => x.k > r.k && x.summary.verdict === 'accuratezza-inferiore')) return r.k;
  }
  return null;
}

// Esito dell'accettazione: OFF con un run corretto senza mcp__ptc__*, ON con almeno una chiamata ptc_run.
function acceptanceOutcome(runs) {
  const reasons = [];
  const off = realRuns(runs, 'off').some((r) => r.answerOk === true && Object.keys(r.toolUses || {}).every((n) => !n.startsWith('mcp__ptc__')));
  const on = realRuns(runs, 'on').some((r) => r.ptcCalls >= 1);
  if (!off) reasons.push('off-non-valido');
  if (!on) reasons.push('on-senza-ptc');
  return { ok: reasons.length === 0, reasons };
}

// ---------- pianificazione, ripresa ----------
function roundOrder(arms, round) { return round % 2 === 0 ? arms : [...arms].reverse(); }

function planSchedule(arms, warmup, rounds, firstRound = 0) {
  const steps = [];
  for (let w = 0; w < warmup; w++) for (const arm of arms) steps.push({ arm, warmup: true });
  for (let r = 0; r < rounds; r++) for (const arm of roundOrder(arms, firstRound + r)) steps.push({ arm, warmup: false });
  return steps;
}

function sameSetup(prev, opts, label) {
  const arms = Array.isArray(prev.arms) ? prev.arms.join(',') : '';
  if (prev.schema !== 2 || prev.cell !== opts.cell || prev.model !== opts.model || arms !== opts.arms.join(',')) {
    throw new UsageError(`${label}: schema, cella, modello o bracci diversi: non mescolo i dati`);
  }
}

const maxSegment = (runs) => runs.reduce((m, r) => Math.max(m, r.segment || 0), 0);

function lastEnd(prev) {
  const f = Date.parse(prev.finishedAt);
  if (Number.isFinite(f)) return f;
  return prev.runs.reduce((m, r) => Math.max(m, Date.parse(r.endedAt) || 0), 0);
}

function mergeResume({ existing, inherited, opts, nowMs }) {
  if (existing) {
    sameSetup(existing, opts, 'results.json esistente');
    const seg = maxSegment(existing.runs);
    const stale = seg === 0 || nowMs - lastEnd(existing) > SESSION_GAP_MS;
    return { runs: existing.runs, segment: stale ? seg + 1 : seg, warmupNeeded: stale, startedAt: existing.startedAt };
  }
  if (inherited) {
    sameSetup(inherited, opts, '--resume-from');
    return { runs: inherited.runs.map((r) => ({ ...r })), segment: maxSegment(inherited.runs) + 1, warmupNeeded: true, startedAt: null };
  }
  return { runs: [], segment: 1, warmupNeeded: true, startedAt: null };
}

// ---------- JSON e tabella ----------
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

const fmt = (v) => (v === null || v === undefined ? 'n/d' : String(Math.round(v * 10000) / 10000));
const pct = (v) => (v === null || v === undefined ? 'n/d' : `${v.toFixed(1)}%`);
const range = (s) => `${fmt(s.median)} [${fmt(s.min)}-${fmt(s.max)}]`;

function summaryRows(res2) {
  const rows = ['| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |', '|---|---|---|---|---|---|---|'];
  for (const arm of res2.arms) {
    const s = res2.summary[arm];
    rows.push(`| ${arm} | ${s.nAttempts} | ${s.nConformi} | ${s.nCorrect} | ${s.nValid} | ${s.nonConformi} | ${range(s)} |`);
  }
  const s = res2.summary;
  if (s.delta) rows.push('', `Delta ON-OFF: ${fmt(s.delta.abs)} (${pct(s.delta.pct)}); p: ${fmt(s.p)}; verdetto: ${s.verdict}`);
  return rows;
}

function runRows(res2) {
  const rows = ['| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |', '|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of res2.runs) {
    rows.push(`| ${r.arm} | ${r.segment} | ${r.warmup} | ${r.attempt} | ${r.validCost} | ${r.reason ?? ''} | ${r.conforme} | ${fmt(r.modelEquivalent)} | ${fmt(r.costUsd)} | ${fmt(r.numTurns)} | ${JSON.stringify(sortKeys(r.toolUses))} |`);
  }
  return rows;
}

function tableMd(res2) {
  const head = [`# ptc-bench: ${res2.cell} (${res2.model ?? 'modello predefinito'}; bracci ${res2.arms.join(',')})`, ''];
  if (res2.acceptance) head.push(`acceptance: ${res2.acceptance.ok ? 'ok' : 'fallita'}${res2.acceptance.reasons.length ? ` (${res2.acceptance.reasons.join(', ')})` : ''}`, '');
  return head.concat(summaryRows(res2), ['', '## Ripetizioni', ''], runRows(res2)).join('\n') + '\n';
}

function atomicWrite(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function writeOutputs(out, res2) {
  fs.mkdirSync(out, { recursive: true });
  atomicWrite(path.join(out, 'results.json'), JSON.stringify(sortKeys(res2), null, 2) + '\n');
  atomicWrite(path.join(out, 'table.md'), tableMd(res2));
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new UsageError(`${file}: JSON non leggibile (${e.message})`); }
}

// ---------- esecuzione della cella ----------
const validCount = (runs, arm) => realRuns(runs, arm).filter(concluded).length;
const attemptsIn = (runs, arm, segment) => realRuns(runs, arm).filter((r) => r.segment === segment).length;
const missing = (runs, opts) => opts.arms.some((a) => validCount(runs, a) < opts.reps);
const pending = (state, arm, opts) => validCount(state.runs, arm) < opts.reps && attemptsIn(state.runs, arm, state.segment) < opts.maxAttempts;

function makeHeader(opts, merged, version, ctx) {
  const prompts = {};
  for (const arm of opts.arms) prompts[arm] = promptFor(opts.cell, arm);
  return {
    schema: 2, cell: opts.cell, k: kOf(opts.cell), arms: opts.arms, model: opts.model, reps: opts.reps, warmup: opts.warmup,
    prompts, claudeVersion: version, claudeSource: ctx.env.PTC_BENCH_CLAUDE ? 'env' : 'path', caronteCommit: caronteCommit(),
    startedAt: merged.startedAt || new Date(ctx.now()).toISOString(), finishedAt: null,
  };
}

function snapshot(state, opts, ctx) {
  const out = { ...state.header, finishedAt: new Date(ctx.now()).toISOString(), runs: state.runs, summary: summarize(state.runs, opts.arms) };
  if (opts.acceptance) out.acceptance = acceptanceOutcome(state.runs);
  return out;
}

async function runStep(step, state, opts, ctx) {
  const project = state.projects[step.arm];
  resetProject(project);
  const attempt = state.runs.filter((r) => r.arm === step.arm && r.segment === state.segment).length + 1;
  const base = { arm: step.arm, segment: state.segment, warmup: step.warmup, attempt };
  state.runs.push(await runSession(base, state.header.prompts[step.arm], project, opts, ctx));
  writeOutputs(opts.out, snapshot(state, opts, ctx));
}

async function runWarmups(state, opts, ctx, late) {
  if (!state.warmupNeeded) return null;
  for (const step of planSchedule(opts.arms, opts.warmup, 0)) {
    if (late()) return 'deadline';
    await runStep(step, state, opts, ctx);
  }
  return null;
}

async function runLoop(state, opts, ctx) {
  const t0 = ctx.now();
  const late = () => ctx.now() - t0 >= opts.deadlineMs;
  const early = await runWarmups(state, opts, ctx, late);
  if (early) return early;
  let round = Math.min(...opts.arms.map((a) => attemptsIn(state.runs, a, state.segment)));
  while (opts.arms.some((a) => pending(state, a, opts))) {
    for (const arm of roundOrder(opts.arms, round)) {
      if (!pending(state, arm, opts)) continue;
      if (late()) return 'deadline';
      await runStep({ arm, warmup: false }, state, opts, ctx);
    }
    round++;
  }
  return 'attempts';
}

function loadState(opts, ctx) {
  if (opts.resumeFrom && path.dirname(opts.resumeFrom) === opts.out) throw new UsageError('--resume-from non puo stare nella cartella di --out');
  const file = path.join(opts.out, 'results.json');
  const existing = fs.existsSync(file) ? readJson(file) : null;
  const inherited = !existing && opts.resumeFrom ? readJson(opts.resumeFrom) : null;
  return mergeResume({ existing, inherited, opts, nowMs: ctx.now() });
}

async function guardedLoop(state, opts, ctx) {
  try {
    return await runLoop(state, opts, ctx);
  } catch (e) {
    if (!(e instanceof GuardError)) throw e;
    writeOutputs(opts.out, snapshot(state, opts, ctx));
    ctx.log(`INCOMPLETO: ${e.message}`);
    return 'guard';
  }
}

async function executeCell(opts, ctx) {
  const merged = loadState(opts, ctx);
  const state = { runs: merged.runs, segment: merged.segment, warmupNeeded: merged.warmupNeeded, projects: {}, header: null };
  state.header = makeHeader(opts, merged, await claudeVersion(ctx), ctx);
  if (!missing(state.runs, opts)) return finishCell(state, opts, ctx);
  try {
    for (const arm of opts.arms) state.projects[arm] = await setupProject(opts.cell, arm, ctx);
    const why = await guardedLoop(state, opts, ctx);
    if (why === 'guard') return 1;
    if (!missing(state.runs, opts)) return finishCell(state, opts, ctx);
    writeOutputs(opts.out, snapshot(state, opts, ctx));
    ctx.log(why === 'deadline' ? 'INCOMPLETO: scadenza raggiunta, rilanciare per riprendere' : 'INCOMPLETO: tentativi esauriti da fallimenti di esecuzione');
    return 1;
  } finally { cleanupProjects(ctx); }
}

// Sessioni raggiunte: uscita 0, o esito dell'accettazione se richiesta.
function finishCell(state, opts, ctx) {
  const snap = snapshot(state, opts, ctx);
  writeOutputs(opts.out, snap);
  if (!snap.acceptance || snap.acceptance.ok) return 0;
  ctx.log(`ACCETTAZIONE FALLITA: ${snap.acceptance.reasons.join(', ')}`);
  return 1;
}

// ---------- report ----------
const armKey = (r) => `${r.cell}|${r.arms.join(',')}`;

function loadResults(files) {
  const seen = new Map();
  for (const f of files) {
    const r = readJson(f);
    if (!r || r.schema !== 2 || !r.summary || !Array.isArray(r.arms)) throw new UsageError(`${f}: non e un results.json di schema 2`);
    if (seen.has(armKey(r))) throw new UsageError(`${f}: cella duplicata (${armKey(r)})`);
    seen.set(armKey(r), r);
  }
  return [...seen.values()];
}

const isOnOff = (r) => r.arms.join(',') === 'on,off';
const pair = (a, b) => `${a}/${b}`;

function overheadRows(results) {
  const rows = ['| cella | ON | OFF | delta | delta % | n ON/OFF | nonConformi ON/OFF |', '|---|---|---|---|---|---|---|'];
  for (const cell of ['overhead', 'overhead-delega']) {
    const r = results.find((x) => x.cell === cell && isOnOff(x));
    if (!r) continue;
    const s = r.summary;
    rows.push(`| ${cell} | ${fmt(s.on.median)} | ${fmt(s.off.median)} | ${fmt(s.delta.abs)} | ${pct(s.delta.pct)} | ${pair(s.on.nValid, s.off.nValid)} | ${pair(s.on.nonConformi, s.off.nonConformi)} |`);
  }
  return rows;
}

const curveCells = (results) => results.filter((r) => kOf(r.cell) !== null && isOnOff(r)).sort((a, b) => a.k - b.k);

function curveRows(cells) {
  const rows = ['| k | ON mediana | OFF mediana | delta % | costPerCorrect ON | costPerCorrect OFF | accuratezza ON | accuratezza OFF | adozione ON | ptcErrors ON | soloPtc ON | p | verdetto |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of cells) rows.push(curveRow(r));
  return rows;
}

const tok = (v) => (v === null || v === undefined ? 'n/d' : String(Math.round(v)));
const frac = (s) => `${s.nCorrect}/${s.nConformi}`;
const dec = (v, d) => (v === null || v === undefined ? 'n/d' : v.toFixed(d));

function curveRow(r) {
  const s = r.summary, on = s.on, off = s.off;
  const solo = `${tok(on.medianSoloPtc)} (${on.nSoloPtc || 0})`;
  const cells = [r.k, tok(on.median), tok(off.median), pct(s.delta.pct), tok(on.costPerCorrect), tok(off.costPerCorrect), frac(on), frac(off),
    dec(on.adoption, 2), dec(on.ptcErrorsMean, 2), solo, fmt(s.p), s.verdict];
  return `| ${cells.join(' | ')} |`;
}

function conformanceLine(cells) {
  const ok = cells.reduce((t, r) => t + r.summary.on.nConformi, 0);
  const bad = cells.reduce((t, r) => t + r.summary.on.nonConformi, 0);
  return `Conformita ON: ${ok}/${ok + bad}${ok + bad ? ` (${((ok / (ok + bad)) * 100).toFixed(1)}%)` : ''}`;
}

function freeRows(results) {
  const free = results.filter((r) => r.arms.join(',') === 'on-free').sort((a, b) => a.k - b.k);
  if (free.length === 0) return ['- nessuna misura on-free'];
  return free.map((r) => `- k${r.k}: ptc_run adottato in ${r.summary['on-free'].adopted}/${r.summary['on-free'].nAttempts} ripetizioni`);
}

function buildReport(results) {
  const cells = curveCells(results);
  const be = breakEven(cells);
  return [
    START, '## Overhead fisso (ON meno OFF)', '', ...overheadRows(results), '',
    '## Curva per k', '', ...curveRows(cells), '', conformanceLine(cells), '',
    '## Adozione spontanea (on-free)', '', ...freeRows(results), '',
    be === null ? 'breakEven: nessuno' : `breakEven: k=${be}`, '', NOTE_COSTO, END,
  ].join('\n');
}

function replaceBlock(text, block) {
  const a = text.indexOf(START), b = text.indexOf(END);
  if (a >= 0 && b > a) return text.slice(0, a) + block + text.slice(b + END.length);
  return text ? `${text.replace(/\n*$/, '\n')}\n${block}\n` : `${block}\n`;
}

function runReport(argv) {
  const a = parseReportArgs(argv);
  const block = buildReport(loadResults(a.inputs));
  fs.mkdirSync(path.dirname(a.out), { recursive: true });
  const prev = fs.existsSync(a.out) ? fs.readFileSync(a.out, 'utf8') : '';
  fs.writeFileSync(a.out, replaceBlock(prev, block));
  return 0;
}

// ---------- v3 (offline per default; il modello reale non parte mai senza guardia) ----------
const V3_FLAGS = { '--dry-run': false, '--live': false, '--preset': true, '--seed': true, '--out': true, '--budget-usd': true };
const V3_PRESETS = ['offline', 'pilot', 'confirm'];
const V3_RATE_USD_PER_TOKEN = 0.000003;
const V3_COST_FACTOR = { A: 1, B: 1, C: 0.8, D: 0.75, E: 0.6 };

function parseV3Args(argv) {
  const a = { dryRun: false, live: false, preset: 'offline', seed: 20260512, out: null, budget: 0 };
  for (let i = 0; i < argv.length; i++) {
    const f = argv[i];
    if (!(f in V3_FLAGS)) throw new UsageError(`flag v3 sconosciuto: ${f}`);
    const v = V3_FLAGS[f] ? argv[++i] : true;
    if (v === undefined) throw new UsageError(`valore mancante per ${f}`);
    v3Assign(a, f, v);
  }
  if (!V3_PRESETS.includes(a.preset)) throw new UsageError(`preset v3 non valido: ${a.preset}`);
  if (a.dryRun === a.live) throw new UsageError('v3 richiede esattamente uno tra --dry-run e --live');
  return a;
}

function v3Assign(a, f, v) {
  if (f === '--dry-run') a.dryRun = true;
  else if (f === '--live') a.live = true;
  else if (f === '--preset') a.preset = v;
  else if (f === '--out') a.out = v;
  else {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new UsageError(`numero non valido per ${f}: ${v}`);
    if (f === '--seed') a.seed = n; else a.budget = n;
  }
}

function v3Guard(a, ctx) {
  if (ctx.env.PTC_BENCH_V3_LIVE !== '1') throw new UsageError('v3 --live richiede PTC_BENCH_V3_LIVE=1');
  if (!(a.budget > 0)) throw new UsageError('v3 --live richiede --budget-usd maggiore di zero');
  if (typeof ctx.runRow !== 'function') throw new UsageError('runner live non configurato');
}

function v3Bytes(sc, row) {
  const g = sc.generate(row.seed, row.size);
  const files = Array.isArray(g.files) ? g.files : [];
  return Buffer.byteLength(g.request) + files.reduce((t, f) => t + Buffer.byteLength(f.content), 0);
}

// modello stub deterministico: byte -> token (ceil(byte/4)) x tariffa simulata costante
function stubRun(row, sc) {
  const rng = scen.mulberry32(scen.mix(row.seed, scen.hashStr(`${row.block}|${row.variant}`)));
  const tokens = Math.ceil(v3Bytes(sc, row) / 4) * row.turns;
  const retries = rng() < 0.1 ? 1 : 0;
  const costUsd = tokens * V3_RATE_USD_PER_TOKEN * V3_COST_FACTOR[row.variant] * (1 + retries);
  return { exact: rng() < 0.95, costUsd, retries };
}

function v3Record(row, res) {
  return { block: row.block, scenario: row.scenario, variant: row.variant, exact: res.exact, costUsd: res.costUsd, retries: res.retries };
}

function v3Blocks(plan) {
  const blocks = [];
  for (const row of plan) {
    const last = blocks[blocks.length - 1];
    if (last && last[0].block === row.block) last.push(row); else blocks.push([row]);
  }
  return blocks;
}

async function v3Execute(a, plan, ctx) {
  const records = [];
  let spent = 0;
  for (const block of v3Blocks(plan)) {
    if (a.live && spent >= a.budget) break;
    const rs = [];
    for (const row of block) {
      const sc = scen.SCENARIOS[row.scenario];
      rs.push(v3Record(row, a.live ? await ctx.runRow(row, sc) : stubRun(row, sc)));
    }
    spent += rs.reduce((t, r) => t + (r.costUsd || 0), 0);
    records.push(...rs);
  }
  return { records, spent };
}

async function runV3(argv, ctx) {
  const a = parseV3Args(argv);
  if (a.live) v3Guard(a, ctx);
  const plan = scen.presetPlan(a.preset, a.seed);
  const { records, spent } = await v3Execute(a, plan, ctx);
  const out = {
    schema: 3, mode: a.live ? 'live' : 'dry-run', preset: a.preset, seed: a.seed,
    plan: plan.length, executions: records.length, spent,
    metrics: metricsV3.report(records, { iterations: 200, seed: a.seed }), records,
  };
  if (a.out) { fs.mkdirSync(path.dirname(a.out), { recursive: true }); fs.writeFileSync(a.out, JSON.stringify(out, null, 2)); }
  return 0;
}

// ---------- punto di ingresso ----------
function makeCtx(over) {
  const o = over || {};
  return {
    runRow: o.runRow || null,
    env: o.env || process.env, projects: [],
    now: o.now || Date.now,
    tmpRoot: o.tmpRoot || os.tmpdir(),
    log: o.log || ((m) => process.stderr.write(m + '\n')),
  };
}

async function main(argv, over) {
  const ctx = makeCtx(over);
  try {
    if (argv[0] === 'report') return runReport(argv.slice(1));
    if (argv[0] === 'v3') return await runV3(argv.slice(1), ctx);
    return await executeCell(parseBenchArgs(argv), ctx);
  } catch (e) {
    ctx.log(`${e instanceof UsageError ? 'ptc-bench' : 'ERRORE'}: ${e.message}`);
    return e instanceof UsageError ? 2 : 1;
  }
}

if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; });

module.exports = {
  main, parseV3Args, runV3, stubRun, parseBenchArgs, parseReportArgs, fixtureFor, expectedAnswer, promptFor, parseStream, countTools, conformance,
  modelEquivalent, inputEquivalent, answerOk, planSchedule, mergeResume, summarize, mannWhitneyP, verdict, breakEven,
  ptcStats, validCost, costPerCorrect, accuracyInferior, acceptanceOutcome, buildReport, replaceBlock, tableMd, median, spawnPlan, invalidReason, checkGuard, CELLS,
};
