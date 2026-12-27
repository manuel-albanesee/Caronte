'use strict';
// Installatore di TLA+ (tla2tools) e Z3: download con curl, sha256 prima di aprire, scrittura atomica.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const zip = require('./zip.cjs');

const Z3_BASE = 'https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/';
const asset = (file, sha256, glibc) => ({ file, sha256, ...(glibc ? { glibc } : {}) });

const TLA = {
  version: '1.7.4',
  url: 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar',
  sha256: '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88',
};
const Z3 = {
  version: '4.13.3',
  assets: {
    'linux-x64': asset('z3-4.13.3-x64-glibc-2.35.zip', '32c7377026733c9d7b33c21cd77a68f50ba682367207b031a6bfd80140a8722f', '2.35'),
    'linux-arm64': asset('z3-4.13.3-arm64-glibc-2.34.zip', '5bc5fd2c501445970de3b13d5699ff601ff51d3e496cb15ce67d7ee2a4a93b03', '2.34'),
    'darwin-x64': asset('z3-4.13.3-x64-osx-13.7.zip', '8d4103854c0b7a59a27ae206d5d0f0fca48b65dbbe4fd1c13eed396d75da092f'),
    'darwin-arm64': asset('z3-4.13.3-arm64-osx-13.7.zip', '2b2c6e23ff5488722bc93002e04c6d6f60d621af9d345f2e05a8691b40280e53'),
    'win32-x64': asset('z3-4.13.3-x64-win.zip', '014e313f5aa414c48f36620a32eced705002fdc8c840ed8a1b51f186f0da0348'),
    'win32-arm64': asset('z3-4.13.3-arm64-win.zip', '4dafcf0100131426ab5a20a012ce9aa9267df091862b4986153fd2a905c83dde'),
  },
};
const MIN_JAVA = 11;
const INSTALL_HINT = 'esegui node tools/formal-tools/formal-tools.cjs install';

// ---- funzioni pure ----

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

function toolsRoot(env, home) {
  return env.CARONTE_FORMAL_TOOLS || path.join(home, '.caronte', 'formal-tools');
}

// Confronto numerico di versioni puntate (es. 2.31 contro 2.35).
function compareVersions(a, b) {
  const [x, y] = [a, b].map(v => String(v).split('.').map(Number));
  const diffs = Array.from({ length: Math.max(x.length, y.length) }, (_, i) => (x[i] || 0) - (y[i] || 0));
  const first = diffs.find(d => d !== 0);
  return first ? Math.sign(first) : 0;
}

function assetFor(platform, arch, glibc, assets = Z3.assets) {
  const found = assets[`${platform}-${arch}`];
  if (!found) throw new Error(`piattaforma non coperta: ${platform}-${arch}`);
  if (found.glibc && glibc && compareVersions(glibc, found.glibc) < 0) {
    throw new Error(`glibc ${glibc} troppo vecchia: serve >= ${found.glibc}`);
  }
  return found;
}

function parseJavaVersion(text) {
  const lines = String(text).split(/\r?\n/).filter(l => !l.startsWith('Picked up'));
  const m = /version "(\d+)(?:\.(\d+))?/.exec(lines.join('\n'));
  if (!m) return null;
  return m[1] === '1' ? Number(m[2]) : Number(m[1]);
}

function javaCommand(env, exists, platform) {
  const exe = platform === 'win32' ? 'java.exe' : 'java';
  const fromHome = env.JAVA_HOME && path.join(env.JAVA_HOME, 'bin', exe);
  return fromHome && exists(fromHome) ? fromHome : 'java';
}

// Quali voci dello zip estrarre: solo z3 (e le dll su Windows), come {entry, name}.
function pickEntries(entries, file, platform) {
  const base = file.replace(/\.zip$/, '') + '/bin/';
  const wanted = platform === 'win32' ? /^(z3\.exe|[^/]+\.dll)$/ : /^z3$/;
  return entries
    .filter(e => e.name.startsWith(base) && wanted.test(e.name.slice(base.length)))
    .map(entry => ({ entry, name: entry.name.slice(base.length) }));
}

const missingMessage = name => `strumento mancante: ${name}; ${INSTALL_HINT}`;
const alteredMessage = name => `strumento alterato: ${name}; ${INSTALL_HINT}`;

// ---- effetti ----

function detectGlibc(platform, report = () => process.report.getReport()) {
  if (platform !== 'linux') return null;
  return report().header.glibcVersionRuntime || null;
}

function defaultDownload(url, dest, platform = process.platform, spawn = spawnSync) {
  const r = spawn(platform === 'win32' ? 'curl.exe' : 'curl', ['-fsSL', '--output', dest, url], { windowsHide: true });
  if (r.error || r.status !== 0) {
    throw new Error(`curl non disponibile o download fallito (${r.error ? r.error.code : r.status}): ${url}`);
  }
}

function defaultRun(cmd, args, spawn = spawnSync) {
  return spawn(cmd, args, { encoding: 'utf8', windowsHide: true });
}

// Le opzioni date (non undefined, null compreso: glibc ignota) sovrascrivono i default.
const isGiven = ([, value]) => value !== undefined;

function context(opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const defaults = {
    env, platform,
    arch: process.arch,
    glibc: detectGlibc(platform),
    root: toolsRoot(env, os.homedir()),
    download: (url, dest) => defaultDownload(url, dest, platform),
    run: defaultRun,
    assets: Z3.assets,
    tla: TLA,
    fs,
  };
  return { ...defaults, ...Object.fromEntries(Object.entries(opts).filter(isGiven)) };
}

const defaultSleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const RETRY_WAIT_MS = 200;

// rename ritentato su EPERM/EBUSY (antivirus e indicizzatori su Windows).
function renameRetry(from, to, fsImpl = fs, attempts = 3, sleep = defaultSleep) {
  for (let i = 1; ; i++) {
    try { return fsImpl.renameSync(from, to); } catch (e) {
      if (i >= attempts || !['EPERM', 'EBUSY'].includes(e.code)) throw e;
      sleep(RETRY_WAIT_MS);
    }
  }
}

function writeAtomic(file, data, c, mode = 0o666) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, data, { flag: 'wx', mode });
    renameRetry(temp, file, c.fs);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

// Scarica in un file temporaneo, verifica lo sha e restituisce i byte; il parziale sparisce sempre.
function fetchVerified(url, expected, c) {
  fs.mkdirSync(c.root, { recursive: true });
  const part = path.join(c.root, `.${crypto.randomUUID()}.part`);
  try {
    c.download(url, part);
    const buf = fs.readFileSync(part);
    const got = sha256(buf);
    if (got !== expected) throw new Error(`sha256 errato per ${url}: atteso ${expected}, ottenuto ${got}`);
    return buf;
  } finally {
    fs.rmSync(part, { force: true });
  }
}

function fileSha(file) {
  return fs.existsSync(file) ? sha256(fs.readFileSync(file)) : null;
}

function readManifest(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')); } catch { return null; }
}

const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');

function installTla(c) {
  const file = path.join(c.root, `tla2tools-${c.tla.version}.jar`);
  if (fileSha(file) !== c.tla.sha256) writeAtomic(file, fetchVerified(c.tla.url, c.tla.sha256, c), c);
  return { path: rel(c.root, file), sha256: c.tla.sha256 };
}

function z3Binary(c) {
  return path.join(c.root, `z3-${Z3.version}`, 'bin', c.platform === 'win32' ? 'z3.exe' : 'z3');
}

function extractZ3(buf, a, c) {
  const picked = pickEntries(zip.readEntries(buf), a.file, c.platform);
  const main = picked.find(p => /^z3(\.exe)?$/.test(p.name));
  if (!main) throw new Error(`z3 non trovato nello zip: ${a.file}`);
  const dir = path.dirname(z3Binary(c));
  for (const p of picked) writeAtomic(path.join(dir, p.name), zip.extract(buf, p.entry), c, c.platform === 'win32' ? 0o666 : 0o755);
  if (c.platform !== 'win32') fs.chmodSync(z3Binary(c), 0o755);
  return zip.extract(buf, main.entry);
}

function installZ3(c, previous) {
  const a = assetFor(c.platform, c.arch, c.glibc, c.assets);
  const bin = z3Binary(c);
  const known = previous && previous.z3;
  if (known && known.asset === a.file && known.zipSha256 === a.sha256 && fileSha(bin) === known.sha256) return known;
  const buf = fetchVerified(Z3_BASE + a.file, a.sha256, c);
  const exe = extractZ3(buf, a, c);
  return { version: Z3.version, asset: a.file, zipSha256: a.sha256, path: rel(c.root, bin), sha256: sha256(exe) };
}

function install(opts) {
  const c = context(opts);
  fs.mkdirSync(c.root, { recursive: true });
  const previous = readManifest(c.root);
  const tla2tools = installTla(c);
  const z3 = installZ3(c, previous);
  writeAtomic(path.join(c.root, 'manifest.json'), JSON.stringify({ version: 1, tla2tools, z3 }, null, 2) + '\n', c);
  const r = c.run(path.join(c.root, z3.path), ['-version']);
  if (r.error || r.status !== 0) throw new Error(`z3 -version non riuscito: ${path.join(c.root, z3.path)}`);
  return { root: c.root, tla2tools, z3 };
}

function checkJava(c) {
  const cmd = javaCommand(c.env, f => fs.existsSync(f), c.platform);
  const r = c.run(cmd, ['-version']);
  const version = r.error || r.status !== 0 ? null : parseJavaVersion(`${r.stderr || ''}\n${r.stdout || ''}`);
  if (version === null) return { cmd, error: 'Java non trovato: installa un JDK >= 11 (es. Temurin 21) o imposta JAVA_HOME' };
  if (version < MIN_JAVA) return { cmd, error: `Java 11 o superiore richiesto: trovato ${version}` };
  return { cmd };
}

// Esito di uno strumento del manifest: percorso assoluto oppure errore.
function checkEntry(c, name, entry) {
  if (!entry) return { error: missingMessage(name) };
  const file = path.join(c.root, entry.path);
  const got = fileSha(file);
  if (got === null) return { error: missingMessage(name) };
  return got === entry.sha256 ? { file } : { error: alteredMessage(name) };
}

// Solo Z3, per il planner: percorso ricontrollato con l'impronta del manifest, oppure un codice di errore. Non serve Java.
function resolveZ3({ env = process.env, home = os.homedir(), root = toolsRoot(env, home) } = {}) {
  const entry = (readManifest(root) || {}).z3;
  const got = entry ? fileSha(path.join(root, entry.path)) : null;
  if (got === null) return { code: 'FV_Z3_MISSING' };
  return got === entry.sha256 ? { file: path.join(root, entry.path), version: entry.version, sha256: got } : { code: 'FV_Z3_ALTERED' };
}

function check(opts) {
  const c = context(opts);
  const manifest = readManifest(c.root) || {};
  const parts = { tla2tools: checkEntry(c, 'tla2tools', manifest.tla2tools), z3: checkEntry(c, 'z3', manifest.z3) };
  const java = checkJava(c);
  const errors = [java.error, parts.tla2tools.error, parts.z3.error].filter(Boolean);
  return { ok: errors.length === 0, tools: { java: java.error ? null : java.cmd, jar: parts.tla2tools.file || null, z3: parts.z3.file || null }, errors };
}

function checkedOrThrow(opts) {
  const r = check(opts);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r;
}

function resolve(opts) {
  return checkedOrThrow(opts).tools;
}

// ---- CLI ----

function runInstall(json, opts) {
  const done = install(opts);
  checkedOrThrow(opts);
  return json ? JSON.stringify(done) : `installato in ${done.root}`;
}

function runCheck(json, opts) {
  const r = checkedOrThrow(opts);
  return json ? JSON.stringify(r) : 'ok';
}

function runPath(json, opts) {
  const tools = resolve(opts);
  return json ? JSON.stringify(tools) : [tools.java, tools.jar, tools.z3].join('\n');
}

const COMMANDS = { install: runInstall, check: runCheck, path: runPath };

function cli(argv, io = {}, opts) {
  const out = io.out || (s => process.stdout.write(s + '\n'));
  const err = io.err || (s => process.stderr.write(s + '\n'));
  const [command, ...flags] = argv;
  if (!Object.hasOwn(COMMANDS, command)) {
    err('uso: formal-tools.cjs install|check|path [--json]');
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

module.exports = {
  TLA, Z3, toolsRoot, assetFor, parseJavaVersion, javaCommand, compareVersions, pickEntries,
  renameRetry, install, check, resolve, resolveZ3, cli, context, detectGlibc, defaultDownload, defaultRun, defaultSleep,
};

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
