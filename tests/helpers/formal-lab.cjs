'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Radice del repository dei sorgenti
const SRC = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(SRC, 'tests', 'fixtures', 'formal', 'findings.json');
const STATES = ['aperto', 'corretto'];

// Vero per le chiavi che l'helper deve togliere dall'ambiente
function isLeaked(key) {
  return key.startsWith('CARONTE_') || key.startsWith('CLAUDE_') || key === 'NODE_OPTIONS';
}

function stripEnv(env) {
  for (const key of Object.keys(env)) {
    if (isLeaked(key)) delete env[key];
  }
  return env;
}

// D6: al caricamento ripulisce process.env
stripEnv(process.env);

function cleanEnv(extra = {}) {
  return { ...stripEnv({ ...process.env }), ...extra };
}

class FormalViolation extends Error {
  constructor(finding, message) {
    super(message);
    this.name = 'FormalViolation';
    this.finding = finding;
  }
}

function check(finding, cond, message) {
  if (!cond) throw new FormalViolation(finding, message);
}

function findings(file = REGISTRY) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || !Array.isArray(data.findings)) throw new Error('registro non valido: findings mancante');
  const seen = new Set();
  for (const f of data.findings) {
    if (seen.has(f.id)) throw new Error('registro non valido: id doppio ' + f.id);
    seen.add(f.id);
    if (!STATES.includes(f.stato)) throw new Error('registro non valido: stato ignoto ' + f.stato + ' per ' + f.id);
  }
  return data.findings;
}

async function knownDefect(id, property, { registry } = {}) {
  const entry = findings(registry).find((f) => f.id === id);
  if (!entry) throw new Error('difetto assente dal registro: ' + id);
  if (entry.stato === 'corretto') {
    await property();
    return;
  }
  try {
    await property();
  } catch (e) {
    if (e instanceof FormalViolation && e.finding === id) return;
    throw e;
  }
  throw new Error(id + ' risulta corretto: aggiorna stato in findings.json');
}

// Su Windows os.tmpdir() puo' contenere un nome 8.3 (RUNNER~1): realpathSync non lo
// espande, realpathSync.native sì, e delivery.cjs usa .native per il perimetro.
function tempDir(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'formal-lab-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function put(root, rel, value) {
  const target = path.join(root, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  return target;
}

function gitRepo(t, files = { 'a.txt': 'a.txt\n', 'b.txt': 'b.txt\n' }) {
  const root = tempDir(t);
  const env = cleanEnv({ GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1' });
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
    if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr);
  };
  git('init', '-q');
  git('config', 'user.name', 'formal');
  git('config', 'user.email', 'formal@example.invalid');
  for (const [rel, value] of Object.entries(files)) put(root, rel, value);
  git('add', '.');
  git('commit', '-qm', 'iniziale');
  return root;
}

// Alla prima lettura che soddisfa match esegue action dopo la lettura reale
function interleaveRead(match, action, body) {
  const original = fs.readFileSync;
  let hits = 0;
  fs.readFileSync = function patched(file, ...rest) {
    const content = original.call(fs, file, ...rest);
    if (hits === 0 && match(String(file))) {
      hits += 1;
      action();
    }
    return content;
  };
  let result;
  try {
    result = body();
  } finally {
    fs.readFileSync = original;
  }
  if (hits === 0) throw new Error('interleaving non raggiunto');
  return { result, hits };
}

function trySymlink(t, target, link) {
  try {
    fs.symlinkSync(target, link);
    return true;
  } catch (e) {
    if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e;
    t.skip('symlink non permesso: ' + e.code);
    return false;
  }
}

module.exports = {
  FormalViolation, check, findings, knownDefect, SRC, tempDir, gitRepo, put, interleaveRead, trySymlink, cleanEnv,
};
