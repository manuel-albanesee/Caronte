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
const USAGE = 'uso: lint-tools.cjs install|check [eslint|ruff] [--json]';
const RUFF_VERSION = '0.16.9';
const RUFF_REQUIREMENTS = path.join(__dirname, 'ruff', 'requirements.txt');
const RUFF_HINT = 'esegui node tools/static-analysis/lint-tools.cjs install ruff';
const PIP_FLAGS = ['--require-hashes', '--no-deps', '--only-binary=:all:', '--no-compile', '--disable-pip-version-check'];
const UNKNOWN_BINARY = 'binario diverso';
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

function baseContext({ env = process.env, home = os.homedir(), platform = process.platform, run = defaultRun, sleep = defaultSleep } = {}) {
  return { env, root: toolsRoot(env, home), platform, run, sleep };
}

function context(opts) {
  const lock = fs.readFileSync(path.join(TEMPLATE_DIR, 'package-lock.json'));
  const lockSha256 = sha256(lock);
  const base = baseContext(opts);
  return { ...base, lock, lockSha256, dir: path.join(base.root, `eslint-${lockSha256.slice(0, 8)}`) };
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

// Pubblica la cartella nuova: prima il rename diretto; se fallisce riusa una cartella già valida,
// altrimenti sposta di lato quella esistente e riprova una volta. Una cartella valida non viene mai spostata.
function publish(c, part, dir, isValid) {
  if (isValid()) return;
  const old = path.join(c.root, `.${crypto.randomUUID()}.old`);
  try {
    try {
      renameRetry(part, dir, { sleep: c.sleep });
    } catch (e) {
      if (isValid()) return;
      if (fs.existsSync(dir)) renameRetry(dir, old, { sleep: c.sleep });
      renameRetry(part, dir, { sleep: c.sleep });
    }
  } finally {
    fs.rmSync(old, { recursive: true, force: true });
  }
}

function installInto(c, build, isValid) {
  fs.mkdirSync(c.root, { recursive: true });
  const part = path.join(c.root, `.${crypto.randomUUID()}.part`);
  try {
    build(part);
    publish(c, part, c.dir, isValid);
  } finally {
    fs.rmSync(part, { recursive: true, force: true });
  }
}

function install(opts) {
  const c = context(opts);
  const done = { dir: c.dir, lockSha256: c.lockSha256 };
  if (check(opts).ok) return done;
  installInto(c, part => buildPart(c, part), () => check(opts).ok);
  return done;
}

// ---- Ruff ----

const ruffMissing = () => `analizzatore mancante: ruff; ${RUFF_HINT}`;
const ruffAltered = found => `analizzatore alterato: ruff (atteso ${RUFF_VERSION}, trovato ${found}); ${RUFF_HINT}`;
const pipFailed = code => `pip non disponibile o installazione fallita (${code})`;

function ruffContext(opts) {
  const base = baseContext(opts);
  const reqSha256 = sha256(fs.readFileSync(RUFF_REQUIREMENTS, 'utf8').replace(/\r\n/g, '\n'));
  return { ...base, reqSha256, dir: path.join(base.root, `ruff-${reqSha256.slice(0, 8)}`) };
}

function ruffBinary(dir, platform = process.platform) {
  const names = platform === 'win32' ? ['bin/ruff.exe', 'Scripts/ruff.exe'] : ['bin/ruff'];
  const paths = names.map(n => path.join(dir, ...n.split('/')));
  return paths.find(p => fs.existsSync(p)) || paths[paths.length - 1];
}

function fileSha(file) {
  try { return sha256(fs.readFileSync(file)); } catch { return null; }
}

function ruffVersionFromOutput(stdout) {
  const [name, version] = String(stdout || '').split(/\r?\n/)[0].trim().split(/\s+/);
  return name === 'ruff' && version && /^\d/.test(version) ? version : null;
}

function foundVersion(c, bin) {
  const r = c.run(bin, ['--version'], { env: c.env, shell: false });
  const version = r && r.status === 0 ? ruffVersionFromOutput(r.stdout) : null;
  return version || UNKNOWN_BINARY;
}

function ruffErrors(c, dir) {
  const m = readJson(path.join(dir, 'manifest.json'));
  const valid = m && m.version === 1 && m.reqSha256 === c.reqSha256 && typeof m.binSha256 === 'string';
  const bin = ruffBinary(dir, c.platform);
  const actual = valid ? fileSha(bin) : null;
  if (actual === null) return [ruffMissing()];
  if (actual !== m.binSha256) return [ruffAltered(foundVersion(c, bin))];
  return m.ruff === RUFF_VERSION ? [] : [ruffAltered(String(m.ruff))];
}

function checkRuff(opts) {
  const c = ruffContext(opts);
  const errors = ruffErrors(c, c.dir);
  return { ok: errors.length === 0, dir: c.dir, errors };
}

function pythonCommand(env, platform) {
  return env.CARONTE_PYTHON || (platform === 'win32' ? 'python' : 'python3');
}

function runPip(c, part) {
  const args = ['-m', 'pip', 'install', ...PIP_FLAGS, '--target', part, '-r', RUFF_REQUIREMENTS];
  const r = c.run(pythonCommand(c.env, c.platform), args, { env: c.env, shell: false });
  if (r.error || r.status !== 0) {
    const code = r.error ? (r.error.code || r.error.message) : r.status;
    throw new Error(pipFailed(code));
  }
}

function buildRuffPart(c, part) {
  runPip(c, part);
  const binSha256 = fileSha(ruffBinary(part, c.platform));
  if (binSha256 === null) throw new Error(ruffMissing());
  const manifest = { version: 1, reqSha256: c.reqSha256, ruff: RUFF_VERSION, binSha256 };
  fs.writeFileSync(path.join(part, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}

function installRuff(opts) {
  const c = ruffContext(opts);
  const done = { dir: c.dir, reqSha256: c.reqSha256 };
  if (checkRuff(opts).ok) return done;
  installInto(c, part => buildRuffPart(c, part), () => checkRuff(opts).ok);
  return done;
}

// ---- CLI ----

const TOOLS = {
  eslint: { install, check },
  ruff: { install: installRuff, check: checkRuff },
};

// Nome scelto dalla riga di comando: senza nome vale ESLint, ruff solo se nominato, altrimenti null.
function selectTool(names) {
  if (names.length === 0) return 'eslint';
  return names.length === 1 && Object.hasOwn(TOOLS, names[0]) ? names[0] : null;
}

function runInstall(json, opts, tool) {
  const done = TOOLS[tool].install(opts);
  return json ? JSON.stringify(done) : `installato in ${done.dir}`;
}

function runCheck(json, opts, tool) {
  const checked = TOOLS[tool].check(opts);
  if (checked.errors.length) throw new Error(checked.errors.join('\n'));
  return json ? JSON.stringify(checked) : 'ok';
}

const COMMANDS = { install: runInstall, check: runCheck };

function cli(argv, io = {}, opts) {
  const out = io.out || (s => process.stdout.write(s + '\n'));
  const err = io.err || (s => process.stderr.write(s + '\n'));
  const [command, ...rest] = argv;
  const tool = selectTool(rest.filter(a => !a.startsWith('--')));
  if (!Object.hasOwn(COMMANDS, command) || !tool) {
    err(USAGE);
    return 2;
  }
  try {
    out(COMMANDS[command](rest.includes('--json'), opts, tool));
    return 0;
  } catch (e) {
    err(e.message);
    return 1;
  }
}

module.exports = {
  PINNED, RUFF_VERSION, toolsRoot, renameRetry, npmCommand, defaultSleep, install, check, installRuff, checkRuff, ruffBinary, cli,
};

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
