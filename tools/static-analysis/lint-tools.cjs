'use strict';
// Installatore di ESLint con sonarjs: cartella fuori dal repository, npm ci con lockfile, scrittura atomica.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const TEMPLATE_DIR = path.join(__dirname, 'eslint');
const PINNED = JSON.parse(fs.readFileSync(path.join(TEMPLATE_DIR, 'package.json'), 'utf8')).dependencies;
const INSTALL_HINT = 'esegui node tools/static-analysis/lint-tools.cjs install';
const USAGE = 'uso: lint-tools.cjs install|check [--json]';
const NPM_ARGS = ['ci', '--ignore-scripts', '--no-audit', '--no-fund'];
const RENAME_CODES = ['EPERM', 'EBUSY', 'EACCES'];
const RETRY_WAIT_MS = 200;

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const missingMessage = () => `analizzatore mancante: eslint; ${INSTALL_HINT}`;
const alteredMessage = (name, found) => `analizzatore alterato: eslint (atteso ${name}@${PINNED[name]}, trovato ${found}); ${INSTALL_HINT}`;
const failedMessage = code => `npm non disponibile o installazione fallita (${code}): ${INSTALL_HINT}`;

function toolsRoot(env, home) {
  return env.CARONTE_LINT_TOOLS || path.join(home, '.caronte', 'lint-tools');
}

const defaultSleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// rename ritentato su EPERM/EBUSY/EACCES (antivirus e indicizzatori su Windows).
function renameRetry(from, to, opts = {}) {
  const { attempts = 3, sleep = defaultSleep, fsImpl = fs } = opts;
  for (let i = 1; ; i++) {
    try { return fsImpl.renameSync(from, to); } catch (e) {
      if (i >= attempts || !RENAME_CODES.includes(e.code)) throw e;
      sleep(RETRY_WAIT_MS);
    }
  }
}

// npm da npm_execpath (eseguito con node) se c'è, altrimenti `npm`.
// La shell serve solo per `npm` su win32 (npm.cmd); con node niente shell (percorsi con spazi).
function npmCommand(env, platform) {
  if (env.npm_execpath) return { command: process.execPath, prefix: [env.npm_execpath], shell: false };
  return { command: 'npm', prefix: [], shell: platform === 'win32' };
}

function defaultRun(command, args, options) {
  return spawnSync(command, args, { ...options, stdio: 'pipe', encoding: 'utf8' });
}

function context({ env = process.env, home = os.homedir(), platform = process.platform, run = defaultRun, sleep = defaultSleep } = {}) {
  const lock = fs.readFileSync(path.join(TEMPLATE_DIR, 'package-lock.json'));
  const lockSha256 = sha256(lock);
  const root = toolsRoot(env, home);
  return { env, root, lock, lockSha256, platform, run, sleep, dir: path.join(root, `eslint-${lockSha256.slice(0, 8)}`) };
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function installedVersion(dir, name) {
  const pkg = readJson(path.join(dir, 'node_modules', name, 'package.json'));
  return pkg && typeof pkg.version === 'string' ? pkg.version : null;
}

// Primo scarto di un pacchetto: null se tutto coincide, altrimenti { found } (found null = mancante).
function packageProblem(dir, packages, name) {
  const declared = packages[name];
  const installed = installedVersion(dir, name);
  if (declared === undefined || installed === null) return { found: null };
  const wrong = [declared, installed].find(v => v !== PINNED[name]);
  return wrong === undefined ? null : { found: wrong };
}

function packageErrors(dir, packages) {
  const problems = Object.keys(PINNED).map(name => ({ name, problem: packageProblem(dir, packages, name) }));
  const bad = problems.filter(p => p.problem);
  if (bad.some(p => p.problem.found === null)) return [missingMessage()];
  return bad.map(p => alteredMessage(p.name, p.problem.found));
}

function check(opts) {
  const c = context(opts);
  const manifest = readJson(path.join(c.dir, 'manifest.json'));
  const valid = manifest && manifest.version === 1 && manifest.lockSha256 === c.lockSha256 && manifest.packages;
  const errors = valid ? packageErrors(c.dir, manifest.packages) : [missingMessage()];
  return { ok: errors.length === 0, dir: c.dir, errors };
}

function runNpm(c, part) {
  const { command, prefix, shell } = npmCommand(c.env, c.platform);
  const r = c.run(command, [...prefix, ...NPM_ARGS], { cwd: part, env: c.env, shell });
  if (r.error || r.status !== 0) {
    const code = r.error ? (r.error.code || r.error.message) : r.status;
    throw new Error(failedMessage(code));
  }
}

function buildPart(c, part) {
  fs.mkdirSync(part);
  fs.writeFileSync(path.join(part, 'package.json'), fs.readFileSync(path.join(TEMPLATE_DIR, 'package.json')));
  fs.writeFileSync(path.join(part, 'package-lock.json'), c.lock);
  runNpm(c, part);
  const errors = packageErrors(part, PINNED);
  if (errors.length) throw new Error(errors[0]);
  const manifest = { version: 1, lockSha256: c.lockSha256, packages: { ...PINNED } };
  fs.writeFileSync(path.join(part, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}

function install(opts) {
  const c = context(opts);
  const done = { dir: c.dir, lockSha256: c.lockSha256 };
  if (check(opts).ok) return done;
  fs.mkdirSync(c.root, { recursive: true });
  const part = path.join(c.root, `.${crypto.randomUUID()}.part`);
  try {
    buildPart(c, part);
    fs.rmSync(c.dir, { recursive: true, force: true });
    renameRetry(part, c.dir, { sleep: c.sleep });
  } finally {
    fs.rmSync(part, { recursive: true, force: true });
  }
  return done;
}

// ---- CLI ----

function runInstall(json, opts) {
  const done = install(opts);
  return json ? JSON.stringify(done) : `installato in ${done.dir}`;
}

function runCheck(json, opts) {
  const r = check(opts);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return json ? JSON.stringify(r) : 'ok';
}

const COMMANDS = { install: runInstall, check: runCheck };

function cli(argv, io = {}, opts) {
  const out = io.out || (s => process.stdout.write(s + '\n'));
  const err = io.err || (s => process.stderr.write(s + '\n'));
  const [command, ...flags] = argv;
  if (!Object.hasOwn(COMMANDS, command)) {
    err(USAGE);
    return 2;
  }
  try {
    out(COMMANDS[command](flags.includes('--json'), opts));
    return 0;
  } catch (e) {
    err(e.message);
    return 1;
  }
}

module.exports = { PINNED, toolsRoot, renameRetry, npmCommand, defaultSleep, install, check, cli };

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
