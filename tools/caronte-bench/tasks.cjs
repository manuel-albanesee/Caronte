'use strict';
// Lavori TypeScript del bench-kit: i sorgenti stanno nei JSON di tasks/, codificati in base64 di gzip.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const IDS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const TIMEOUT_MS = 60000;
const PACKAGE_FILES = { 'package.json': '{"type":"module"}\n' };
const LOADER = 'for (const f of process.argv.slice(1)) await import(f);';

const buildNodeArgs = (features) => (features.typescript ? ['--no-warnings'] : ['--experimental-strip-types', '--no-warnings']);
const nodeArgs = buildNodeArgs(process.features);

const isDropped = (key) => key === 'NODE_OPTIONS' || key === 'NODE_V8_COVERAGE' || key.startsWith('NODE_TEST');

function cleanEnv(env) {
  const out = {};
  for (const key of Object.keys(env)) {
    if (!isDropped(key)) out[key] = env[key];
  }
  return out;
}

const decode = (b64) => zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
const decodeFiles = (files) => Object.fromEntries(Object.entries(files).map(([p, b64]) => [p, decode(b64)]));
const decodeMutant = (m) => ({ id: m.id, file: m.file, find: decode(m.find), replace: decode(m.replace) });

function applyPatch(text, find, replace) {
  const parts = text.split(find);
  if (parts.length !== 2) throw new Error(`patch non applicabile: ${parts.length - 1} occorrenze`);
  return parts.join(replace);
}

function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

const sortKeys = (obj) => Object.fromEntries(Object.keys(obj).sort().map((k) => [k, obj[k]]));
const isPlainObject = (v) => Object.prototype.toString.call(v) === '[object Object]';

function canonicalReplacer(_key, value) {
  if (typeof value === 'string') return value.replace(/\r\n/g, '\n');
  return isPlainObject(value) ? sortKeys(value) : value;
}

const loadTask = (tasksDir, id) => JSON.parse(fs.readFileSync(path.join(tasksDir, `${id}.json`), 'utf8'));
const summary = ({ id, size, bProcedure, goal }) => ({ id, size, bProcedure, goal });

function describeTask(raw) {
  return {
    ...summary(raw),
    start: decodeFiles(raw.start),
    regressions: decodeFiles(raw.regressions),
    oracle: decodeFiles(raw.oracle),
    reference: decodeFiles(raw.reference),
    mutants: raw.mutants.map(decodeMutant),
  };
}

function createKit({ tasksDir, spawn = spawnSync }) {
  const raws = new Map(IDS.map((id) => [id, loadTask(tasksDir, id)]));

  const freezeDigest = () => crypto
    .createHash('sha256')
    .update(JSON.stringify(IDS.map((id) => describeTask(raws.get(id))), canonicalReplacer))
    .digest('hex');

  const oracleFiles = (id) => Object.entries(decodeFiles(raws.get(id).oracle)).map(([p, content]) => ({ path: p, content }));

  function writeWorkspace(id, dir) {
    const raw = raws.get(id);
    writeFiles(dir, { ...decodeFiles(raw.start), ...decodeFiles(raw.regressions), ...PACKAGE_FILES });
  }

  const run = (cwd, args) => spawn(process.execPath, [...nodeArgs, ...args], {
    cwd,
    env: cleanEnv(process.env),
    shell: false,
    timeout: TIMEOUT_MS,
  }).status === 0;

  const runTests = (cwd, files) => run(cwd, ['--test', ...files]);

  const loads = (cwd, files) => run(cwd, ['--input-type=module', '-e', LOADER, ...files.map((f) => pathToFileURL(path.join(cwd, ...f.split('/'))).href)]);

  const stage = (dir, files) => {
    writeFiles(dir, files);
    return dir;
  };

  const patched = (files, m) => ({ ...files, [m.file]: applyPatch(files[m.file], m.find, m.replace) });

  function verifyTask(id, { tmpDir }) {
    const task = describeTask(raws.get(id));
    const oracle = Object.keys(task.oracle);
    const regressions = Object.keys(task.regressions);
    const startFiles = { ...task.start, ...task.regressions, ...task.oracle, ...PACKAGE_FILES };
    const refFiles = { ...startFiles, ...task.reference };
    const startDir = stage(path.join(tmpDir, 'start'), startFiles);
    const refDir = stage(path.join(tmpDir, 'ref'), refFiles);
    return {
      startLoads: loads(startDir, Object.keys(task.start).filter((f) => f.endsWith('.ts'))),
      startRed: !runTests(startDir, oracle),
      regressionsGreenOnStart: runTests(startDir, regressions),
      referenceGreen: runTests(refDir, [...regressions, ...oracle]),
      mutants: task.mutants.map((m) => ({ id: m.id, red: !runTests(stage(path.join(tmpDir, `mut-${m.id}`), patched(refFiles, m)), oracle) })),
    };
  }

  return { TASKS: IDS.map((id) => summary(raws.get(id))), freezeDigest, oracleFiles, writeWorkspace, verifyTask, nodeArgs };
}

module.exports = { ...createKit({ tasksDir: path.join(__dirname, 'tasks') }), createKit, buildNodeArgs, cleanEnv, decode, applyPatch };
