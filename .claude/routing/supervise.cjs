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
  const exit = exitOf(child);
  // Un processo che non si riesce a registrare non deve restare in esecuzione senza controllo.
  try { if (child.pid) onStart(child.pid); } catch (error) { await stopTree(child.pid, { graceMs }); throw error; }
  let timer;
  const expired = new Promise(resolve => { timer = setTimeout(resolve, timeoutMs, null); });
  const result = await Promise.race([exit, expired]);
  clearTimeout(timer);
  if (result) return { ...result, timedOut: false, tree: 'terminato' };
  const tree = await stopTree(child.pid, { graceMs });
  child.unref();
  return { code: null, error: 'ETIMEDOUT', timedOut: true, tree };
}
// Uso interno, come processo: run <richiesta.json> esegue e scrive l'esito accanto; stop <pid> ferma un gruppo e stampa l'esito.
// track {dir, id, runId}: il gruppo resta registrato nella delega finché la sua fine non è provata.
async function runRequest(file) {
  const { command, args, options, track } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const state = track && require('./state.cjs');
  const onStart = pid => { if (track) state.trackProcess(track.dir, track.id, track.runId, pid); };
  const result = await superviseRun(command, args, { ...options, onStart });
  if (track && result.tree !== 'non-provato') state.untrackProcess(track.dir, track.id, track.runId);
  fs.writeFileSync(file + '.esito', JSON.stringify(result), { mode: 0o600 });
}
const supervisor = (args, options) => spawnSync(process.execPath, [__filename, ...args], { windowsHide: true, encoding: 'utf8', ...options });
function outcomeOf(run, file) {
  if (run.error || run.status !== 0) return { status: null, error: { code: run.error?.code || 'ESUPERVISOR' }, tree: 'non-provato' };
  const { code, error, tree } = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { status: code, ...(error ? { error: { code: error } } : {}), tree };
}
// Sostituto di spawnSync per i test mirati: stesso contratto (status, error), ma alla scadenza ferma anche i nipoti.
function superviseSync(command, args, { cwd, env, log, timeout, track }) {
  const request = log + '.richiesta.json';
  fs.writeFileSync(request, JSON.stringify({ command, args, options: { cwd, outFile: log, timeoutMs: timeout }, track }), { mode: 0o600 });
  try {
    const run = supervisor(['run', request], { cwd, env, stdio: 'ignore', timeout: timeout + 10 * GRACE_MS });
    return outcomeOf(run, request + '.esito');
  } finally {
    fs.rmSync(request, { force: true });
    fs.rmSync(request + '.esito', { force: true });
  }
}
const stopSync = pid => supervisor(['stop', String(pid)], { timeout: 10 * GRACE_MS }).stdout?.trim() || 'non-provato';
async function main(action, value) {
  if (action === 'run') return runRequest(value);
  if (action === 'stop') return console.log(await stopTree(Number(value)));
  throw Error('Uso interno: supervise.cjs run <richiesta.json> | stop <pid>');
}
if (require.main === module) main(...process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { superviseRun, superviseSync, stopSync, stopTree, stopWindows, groupGone };
