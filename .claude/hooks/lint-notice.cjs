'use strict';
// SessionStart: passa a Claude l'avviso di `lint.cjs notice`. Non fallisce mai.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REQUEST = 'Riferisci questo avviso all\'utente e non lanciare /correggi-lint finché l\'utente non lo chiede.';

function parseInput(raw) {
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function projectDir(env, input) {
  if (env.CLAUDE_PROJECT_DIR) return env.CLAUDE_PROJECT_DIR;
  return input && typeof input.cwd === 'string' && input.cwd ? input.cwd : '';
}

function noticeText(dir, spawn = spawnSync, exists = fs.existsSync) {
  const script = path.join(dir, 'tools', 'static-analysis', 'lint.cjs');
  if (!dir || !exists(script)) return '';
  const run = spawn(process.execPath, [script, 'notice'], { cwd: dir, encoding: 'utf8', timeout: 3000 });
  if (!run || run.error || run.status !== 0) return '';
  return String(run.stdout || '').trim();
}

function buildOutput(text) {
  if (!text) return '';
  const additionalContext = `${text} ${REQUEST}`;
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } });
}

function main(raw, env = process.env, spawn = spawnSync) {
  try {
    const input = parseInput(raw);
    if (!input) return '';
    return buildOutput(noticeText(projectDir(env, input), spawn));
  } catch {
    return '';
  }
}

module.exports = { REQUEST, parseInput, projectDir, noticeText, buildOutput, main };

if (require.main === module) {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    // stdin non leggibile: silenzio
  }
  const out = main(raw);
  if (out) process.stdout.write(out + '\n');
  process.exit(0);
}
