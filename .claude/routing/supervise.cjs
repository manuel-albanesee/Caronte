'use strict';
// Esegue un comando in un gruppo di processi proprio e, alla scadenza, arresta tutto il gruppo e ne verifica la fine.
// spawnSync da solo ferma il figlio diretto e lascia vivi i nipoti. L'output va su file: un nipote con una pipe aperta non blocca.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const GRACE_MS = 2000;
const POLL_MS = 50;
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

// true se nel gruppo non resta alcun processo. Un errore diverso da ESRCH non è una prova.
function groupGone(pgid) {
  try { process.kill(-pgid, 0); return false; } catch (error) { return error.code === 'ESRCH'; }
}
function signalGroup(pgid, signal) {
  try { process.kill(-pgid, signal); } catch { /* già terminato, oppure non nostro: decide groupGone */ }
}
async function waitGone(pgid, limitMs) {
  const deadline = Date.now() + limitMs;
  while (!groupGone(pgid)) {
    if (Date.now() >= deadline) return false;
    await wait(POLL_MS);
  }
  return true;
}
async function stopPosix(pgid, graceMs) {
  signalGroup(pgid, 'SIGTERM');
  if (await waitGone(pgid, graceMs)) return 'cessato';
  signalGroup(pgid, 'SIGKILL');
  return (await waitGone(pgid, graceMs)) ? 'cessato' : 'non-provato';
}
// taskkill visita l'albero mentre il padre è vivo, ma non dimostra la fine dei nipoti già staccati.
function stopWindows(pid, run = spawnSync) {
  const tool = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
  run(tool, ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
  return 'non-provato';
}
const stopTree = (pid, { platform = process.platform, graceMs = GRACE_MS, run } = {}) => (platform === 'win32' ? stopWindows(pid, run) : stopPosix(pid, graceMs));

function exitOf(child) {
  return new Promise(resolve => {
    child.once('error', error => resolve({ code: null, error: error.code }));
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
}
async function superviseRun(command, args, { cwd, env, outFile, timeoutMs, graceMs = GRACE_MS, onStart = () => {} }) {
  const fd = fs.openSync(outFile, 'a', 0o600);
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', fd, fd], windowsHide: true, detached: process.platform !== 'win32' });
  fs.closeSync(fd);
  if (child.pid) onStart(child.pid);
  const exit = exitOf(child);
  let timer;
  const expired = new Promise(resolve => { timer = setTimeout(resolve, timeoutMs, null); });
  const result = await Promise.race([exit, expired]);
  clearTimeout(timer);
  if (result) return { ...result, timedOut: false, tree: 'terminato' };
  const tree = await stopTree(child.pid, { graceMs });
  child.unref();
  return { code: null, error: 'ETIMEDOUT', timedOut: true, tree };
}
// Uso interno: node supervise.cjs <richiesta.json>. Il chiamante sincrono legge l'esito da <richiesta.json>.esito.
async function main(file) {
  const { command, args, options } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const result = await superviseRun(command, args, options);
  fs.writeFileSync(file + '.esito', JSON.stringify(result), { mode: 0o600 });
}
// Sostituto di spawnSync per i test mirati: stesso contratto (status, error), ma alla scadenza ferma anche i nipoti.
function superviseSync(command, args, { cwd, env, outFile, timeout }) {
  const request = outFile + '.richiesta.json';
  fs.writeFileSync(request, JSON.stringify({ command, args, options: { cwd, outFile, timeoutMs: timeout } }), { mode: 0o600 });
  try {
    const run = spawnSync(process.execPath, [__filename, request], { cwd, env, stdio: 'ignore', windowsHide: true, timeout: timeout + 6 * GRACE_MS });
    if (run.error || run.status !== 0) return { status: null, error: { code: run.error?.code || 'ESUPERVISOR' }, tree: 'non-provato' };
    const { code, error, tree } = JSON.parse(fs.readFileSync(request + '.esito', 'utf8'));
    return { status: code, ...(error ? { error: { code: error } } : {}), tree };
  } finally {
    fs.rmSync(request, { force: true });
    fs.rmSync(request + '.esito', { force: true });
  }
}
if (require.main === module) main(process.argv[2]).catch(() => { process.exitCode = 1; });
module.exports = { superviseRun, superviseSync, stopTree, stopWindows, groupGone };
