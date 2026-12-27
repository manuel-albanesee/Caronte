'use strict';
// Aiuto comune dei test: risposta finta di `lint.cjs check --base --json` e chiave `lint` della ricevuta.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const { PINNED } = require('../../tools/static-analysis/lint-tools.cjs');
const { rulesSha256 } = require('../../tools/static-analysis/eslint-rules.cjs');

const LINT_EXT = /\.[cm]?[jt]sx?$/i;
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const toPosix = (p) => String(p).replace(/\\/g, '/');

function textsOf(root, files) {
  const texts = {};
  for (const rel of files) {
    try {
      texts[rel] = sha256(fs.readFileSync(path.join(root, rel), 'utf8'));
    } catch {
      // file assente: nessuna impronta
    }
  }
  return texts;
}

// Stringa JSON come la stampa `lint.cjs check --base <sha> --json <file...>`.
function checkOutput(root, base, files, over = {}) {
  const list = files.map(toPosix).filter((f) => LINT_EXT.test(f));
  const out = {
    version: 1,
    analyzer: 'eslint',
    tool: `eslint@${PINNED.eslint}`,
    rulesSha256: rulesSha256(),
    base,
    files: list,
    texts: textsOf(root, list),
    new: [],
    old: [],
    fixed: [],
    excepted: [],
    ...over,
  };
  return JSON.stringify(out);
}

// Scrive il log e restituisce l'oggetto `lint` della ricevuta.
function writeLint(root, dir, files, { base, ...over } = {}) {
  const text = checkOutput(root, base, files, over);
  const rel = `${toPosix(dir)}/output/logs/lint.log`;
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
  const { version, texts, ...fields } = JSON.parse(text);
  return {
    ...fields,
    command: `node tools/static-analysis/lint.cjs check --base ${base} --json ${fields.files.join(' ')}`,
    exit: 0,
    log: rel,
    logSha256: sha256(text),
  };
}

function put(root, rel, text = '') {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

const TMP_DIRS = [];
process.on('exit', () => {
  for (const d of TMP_DIRS) fs.rmSync(d, { recursive: true, force: true });
});

// Cartella temporanea con percorso reale, cancellata a fine processo.
function tmpDir(prefix) {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), prefix)));
  TMP_DIRS.push(d);
  return d;
}

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

module.exports = { checkOutput, writeLint, sha256, put, tmpDir, git };
