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

function cmdRun(files, toolsDir, out) {
  const r = checkTools(toolsDir);
  if (!r.ok) {
    out(`Impossibile eseguire: tool mancanti (${r.missing.join(', ')}). Usa --check.`);
    return 1;
  }
  const plan = buildPlan({ files, toolsDir });
  describePlan(plan).forEach(out);
  let status = 0;
  for (const c of plan.commands) {
    out(`> ${formatCommand(c)}`);
    const res = spawnSync(c.bin, c.args, { cwd: c.cwd, stdio: 'inherit' });
    if (res.status !== 0) status = res.status || 1;
  }
  return status;
}

function main(argv, env = process.env, out = (s) => console.log(s)) {
  const [mode, ...files] = argv;
  const toolsDir = defaultToolsDir(env);
  const modes = {
    '--check': () => cmdCheck(toolsDir, out),
    '--plan': () => cmdPlan(files, toolsDir, out),
    '--run': () => cmdRun(files, toolsDir, out),
  };
  if (!modes[mode]) {
    out('Uso: ub-quality.cjs --check | --plan <file...> | --run <file...>');
    return 2;
  }
  return modes[mode]();
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildPlan, checkTools, defaultToolsDir, main };
