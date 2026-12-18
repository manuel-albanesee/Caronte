#!/usr/bin/env node
'use strict';
// Wrapper dei tool di qualita' di ub-mode (crapper, dryer, mutator).
// Nessuna dipendenza, nessuna rete, nessuna installazione: stampa i comandi;
// esegue solo con --run e solo se i tool sono presenti.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = ['crapper', 'dryer', 'mutator'];
const SUPPORTED = new Set(['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.py', '.rs', '.go', '.java']);
const DRYER_EXT = new Set(['.clj', '.cljc', '.cljs', '.cljd', '.bb', '.java', '.go', '.ts', '.tsx', '.mts', '.cts', '.rs', '.py', '.swift']);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PIN_NOTE = 'Nota: se compare ImportError su `download`, nel .venv del tool eseguire: pip install "tree-sitter-language-pack<2"';
const TEST_PATTERN = /(^|[\\/])(tests?|__tests__|spec)[\\/]|\.(test|spec)\.[^.]+$|_test\.[^.]+$|(^|[\\/])test_[^\\/]+$/;

function defaultToolsDir(env = process.env) {
  return env.UB_TOOLS_DIR || path.join(os.homedir(), '.caronte', 'ub-tools');
}

function checkTools(toolsDir) {
  const missing = TOOLS.filter((t) => !fs.existsSync(path.join(toolsDir, t)));
  return { ok: missing.length === 0, missing };
}

function isRelevant(file) {
  return SUPPORTED.has(path.extname(file).toLowerCase()) && !TEST_PATTERN.test(file);
}

function supportsTool(tool, file) {
  return tool !== 'dryer' || DRYER_EXT.has(path.extname(file).toLowerCase());
}

function buildPlan({ files, toolsDir, root = PROJECT_ROOT }) {
  const kept = files.filter(isRelevant);
  const skipped = files.filter((f) => !isRelevant(f));
  const notes = kept.filter((f) => !supportsTool('dryer', f)).map((f) => `dryer: non supporta ${f}`);
  const commands = TOOLS
    .map((tool) => ({ tool, bin: path.join(toolsDir, tool), cwd: root, args: kept.filter((f) => supportsTool(tool, f)) }))
    .filter((c) => c.args.length > 0);
  return { commands, skipped, notes };
}

function cloneLines(missing) {
  return missing.map((t) => `git clone https://github.com/unclebob/${t}`);
}

function formatCommand(c) {
  return `${c.bin} ${c.args.join(' ')}`;
}

function describeSkipped(skipped) {
  return skipped.map((f) => `scartato (test, documentazione o estensione non supportata): ${f}`);
}

function describePlan(plan) {
  return [...describeSkipped(plan.skipped), ...plan.notes];
}

function cmdCheck(toolsDir, out) {
  const r = checkTools(toolsDir);
  if (r.ok) {
    out(`Tool presenti in ${toolsDir}`);
    out(PIN_NOTE);
    return 0;
  }
  out(`Tool mancanti in ${toolsDir}: ${r.missing.join(', ')}`);
  out(`Da eseguire a mano in ${toolsDir} (mutator richiede crapper accanto):`);
  cloneLines(r.missing).forEach(out);
  out(PIN_NOTE);
  return 1;
}

function cmdPlan(files, toolsDir, out) {
  const plan = buildPlan({ files, toolsDir });
  describePlan(plan).forEach(out);
  plan.commands.forEach((c) => out(formatCommand(c)));
  return 0;
}

const NODE_OPTIONS_MUTATOR = '--preserve-symlinks --preserve-symlinks-main';
const EPERM_HINT = 'Il mutator usa symlink: abilita la Modalita sviluppatore (Impostazioni > Sistema > Per sviluppatori) oppure assegna il privilegio "Creare collegamenti simbolici" (secpol.msc > Criteri locali > Assegnazione diritti utente) e riapri la sessione.';
const NO_SHELL_MSG = 'Impossibile eseguire: nessuna shell POSIX (sh o bash) trovata nel PATH ne in Program Files\\Git. Installa Git for Windows.';

function defaultDeps() {
  return { spawn: spawnSync, platform: process.platform, exists: fs.existsSync };
}

function parseRunArgs(args) {
  const files = [];
  let testCommand;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--test-command') testCommand = args[++i];
    else files.push(args[i]);
  }
  return { files, testCommand };
}

function shellCandidates(env) {
  const w = path.win32;
  const fromPath = (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean)
    .filter((d) => !/system32/i.test(d))
    .flatMap((d) => [w.join(d, 'sh.exe'), w.join(d, 'bash.exe')]);
  const pf = env.ProgramFiles || 'C:\\Program Files';
  return [...fromPath, w.join(pf, 'Git', 'bin', 'sh.exe'), w.join(pf, 'Git', 'usr', 'bin', 'sh.exe')];
}

function findShell(env, exists) {
  return shellCandidates(env).find((p) => exists(p)) || null;
}

function buildInvocation(c, { platform, shell, testCommand, env }) {
  const isMutator = c.tool === 'mutator';
  const args = isMutator && testCommand ? ['--test-command', testCommand, ...c.args] : c.args;
  const childEnv = isMutator ? { ...env, NODE_OPTIONS: NODE_OPTIONS_MUTATOR } : env;
  if (platform === 'win32') return { cmd: shell, args: [path.join(c.bin, c.tool), ...args], env: childEnv };
  return { cmd: c.bin, args, env: childEnv };
}

function isEperm(res) {
  return (res.error && res.error.code === 'EPERM') || /EPERM/.test(String(res.stderr || ''));
}

function failureReason(tool, res) {
  if (res.error) return `${tool}: errore di avvio (${res.error.message})`;
  if (res.status === null || res.status === undefined) return `${tool}: terminato senza codice di uscita (${res.signal || 'segnale sconosciuto'})`;
  return null;
}

function runTool(c, ctx) {
  const inv = buildInvocation(c, ctx);
  ctx.out(`> ${formatCommand(c)}`);
  const stdio = c.tool === 'mutator' ? ['inherit', 'inherit', 'pipe'] : 'inherit';
  const res = ctx.spawn(inv.cmd, inv.args, { cwd: c.cwd, stdio, env: inv.env, encoding: 'utf8' });
  if (typeof res.stderr === 'string' && res.stderr) process.stderr.write(res.stderr);
  const reason = failureReason(c.tool, res);
  if (reason) ctx.out(reason);
  if (c.tool === 'mutator' && isEperm(res)) ctx.out(EPERM_HINT);
  return reason ? 1 : res.status;
}

function cmdRun(files, toolsDir, out, { testCommand, env = process.env, deps = defaultDeps() } = {}) {
  const r = checkTools(toolsDir);
  if (!r.ok) {
    out(`Impossibile eseguire: tool mancanti (${r.missing.join(', ')}). Usa --check.`);
    cloneLines(r.missing).forEach(out);
    return 1;
  }
  const shell = deps.platform === 'win32' ? findShell(env, deps.exists) : null;
  if (deps.platform === 'win32' && !shell) {
    out(NO_SHELL_MSG);
    return 1;
  }
  const plan = buildPlan({ files, toolsDir });
  describePlan(plan).forEach(out);
  const ctx = { out, spawn: deps.spawn, platform: deps.platform, shell, testCommand, env };
  return plan.commands.reduce((worst, c) => Math.max(worst, runTool(c, ctx)), 0);
}

function main(argv, env = process.env, out = (s) => console.log(s), deps = defaultDeps()) {
  const [mode, ...rest] = argv;
  const toolsDir = defaultToolsDir(env);
  const { files, testCommand } = parseRunArgs(rest);
  const modes = {
    '--check': () => cmdCheck(toolsDir, out),
    '--plan': () => cmdPlan(files, toolsDir, out),
    '--run': () => cmdRun(files, toolsDir, out, { testCommand, env, deps }),
  };
  if (!modes[mode]) {
    out('Uso: ub-quality.cjs --check | --plan <file...> | --run [--test-command "<cmd>"] <file...>');
    return 2;
  }
  return modes[mode]();
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildPlan, checkTools, defaultToolsDir, main, findShell, buildInvocation, parseRunArgs };
