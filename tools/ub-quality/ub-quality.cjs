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

function buildPlan({ files, toolsDir }) {
  const kept = files.filter(isRelevant);
  const skipped = files.filter((f) => !isRelevant(f));
  const commands = kept.length
    ? TOOLS.map((tool) => ({ tool, cwd: path.join(toolsDir, tool), args: kept.slice() }))
    : [];
  return { commands, skipped };
}

function cloneLines(missing) {
  return missing.map((t) => `git clone https://github.com/unclebob/${t}`);
}

function formatCommand(c) {
  return `./${c.tool} ${c.args.join(' ')}`;
}

function describeSkipped(skipped) {
  return skipped.map((f) => `scartato (test, documentazione o estensione non supportata): ${f}`);
}

function cmdCheck(toolsDir, out) {
  const r = checkTools(toolsDir);
  if (r.ok) {
    out(`Tool presenti in ${toolsDir}`);
    return 0;
  }
  out(`Tool mancanti in ${toolsDir}: ${r.missing.join(', ')}`);
  out(`Da eseguire a mano in ${toolsDir} (mutator richiede crapper accanto):`);
  cloneLines(r.missing).forEach(out);
  return 1;
}

function cmdPlan(files, toolsDir, out) {
  const plan = buildPlan({ files, toolsDir });
  describeSkipped(plan.skipped).forEach(out);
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
  describeSkipped(plan.skipped).forEach(out);
  let status = 0;
  for (const c of plan.commands) {
    out(`> ${formatCommand(c)}`);
    const res = spawnSync(path.join(c.cwd, c.tool), c.args, { cwd: c.cwd, stdio: 'inherit' });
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
