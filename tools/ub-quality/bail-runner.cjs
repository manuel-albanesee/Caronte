#!/usr/bin/env node
'use strict';
// Esegue i test uno alla volta (nell ordine degli argomenti) e si ferma al primo codice non zero.
const nodeFs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let counter = 0;

function pidAlive(pid, kill = process.kill) {
  try { kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
}

function staleOwner(dir, f, self) {
  let text;
  try { text = f.readFileSync(path.join(dir, '.owner'), 'utf8').trim(); } catch { return false; }
  if (!/^[1-9][0-9]*$/.test(text)) return false;
  const pid = Number(text);
  return pid !== self && !pidAlive(pid);
}

function cleanStale(base, f, self = process.pid, prefix = 'br-') {
  let names;
  try { names = f.readdirSync(base); } catch { return; }
  for (const n of names.filter((x) => x.startsWith(prefix))) {
    const dir = path.join(base, n);
    if (staleOwner(dir, f, self)) f.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function logLine(env, f, line) {
  if (env.UB_BAIL_LOG) f.appendFileSync(env.UB_BAIL_LOG, `${line}\n`);
}

function makeEnvDir(env, f) {
  if (!env.UB_BAIL_TMP) return null;
  const dir = f.mkdtempSync(path.join(env.UB_BAIL_TMP, 'br-'));
  f.writeFileSync(path.join(dir, '.owner'), String(process.pid));
  return dir;
}

function runAll(files, env, deps, dir) {
  const { UB_BAIL_LOG: _log, ...rest } = env;
  const childEnv = dir ? { ...rest, TMPDIR: dir, TMP: dir, TEMP: dir } : rest;
  for (const file of files) {
    const r = deps.spawn(process.execPath, ['--test', file], { stdio: 'inherit', env: childEnv });
    if (r.status !== 0) return r.status === null ? 1 : r.status;
  }
  return 0;
}

function run(files, env = process.env, deps = {}) {
  const d = { fs: nodeFs, spawn: spawnSync, err: (m) => process.stderr.write(m), ...deps };
  if (!files.length) return 2;
  const id = `${process.pid}-${++counter}`;
  logLine(env, d.fs, `start ${id}`);
  let dir = null;
  try {
    if (env.UB_BAIL_TMP) cleanStale(env.UB_BAIL_TMP, d.fs);
    dir = makeEnvDir(env, d.fs);
    return runAll(files, env, d, dir);
  } catch (e) {
    if (e && e.code === 'ENOSPC') {
      logLine(env, d.fs, `enospc ${id} ${e.message}`);
      d.err(`${e.message}\n`);
      return 1;
    }
    throw e;
  } finally {
    if (dir) d.fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    logLine(env, d.fs, `end ${id}`);
  }
}

if (require.main === module) process.exitCode = run(process.argv.slice(2));

module.exports = { run, cleanStale, pidAlive };
