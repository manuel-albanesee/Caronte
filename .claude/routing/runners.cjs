'use strict';
// Registro dei runner di test (node, vitest, jest): grammatica del comando, argomenti, prerequisiti.
const fs = require('node:fs');
const path = require('node:path');

const rules = require('./rules.cjs');

const BAIL = 'node tools/ub-quality/bail-runner.cjs';
const REMAP_FLAGS = rules.REMAP_FLAGS.map((f) => f.replace(/=$/, ''));
const TS_FILE = /\.[cm]?ts$/i;

function isDash(token) { return token.startsWith('-'); }

function splitCommand(cmd) {
  if (typeof cmd !== 'string') return null;
  return cmd.trim().split(/\s+/);
}

// Prefisso fisso, poi solo test senza opzioni (vitest e jest).
function parsePrefixed(runner, prefix, rest) {
  if (!prefix.every((token, i) => rest[i] === token)) return null;
  const tests = rest.slice(prefix.length);
  if (!tests.length || tests.some(isDash)) return null;
  return { runner, tests };
}

function parseNode(rest) {
  if (rest[0] !== argsPrefix('node')[0]) return null;
  const tail = rest.slice(1);
  if (tail.some((t) => REMAP_FLAGS.includes(t))) return null;
  const tests = tail.filter((t) => !isDash(t));
  if (!tests.length) return null;
  return { runner: 'node', tests, flags: tail.filter(isDash) };
}

// Token dopo 'node' del prefisso registrato in rules.cjs.
function prefixOf(runner) { return rules.RUNNERS[runner].prefix; }
function argsPrefix(runner) { return prefixOf(runner).slice(1); }

function parseVitest(rest) { return parsePrefixed('vitest', argsPrefix('vitest'), rest); }
function parseJest(rest) { return parsePrefixed('jest', argsPrefix('jest'), rest); }

function parsePytest(rest) { return parsePrefixed('pytest', argsPrefix('pytest'), rest); }

// Parser per primo token del comando; python3 si legge come python.
const PARSERS = {
  node: [parseNode, parseVitest, parseJest],
  python: [parsePytest],
  python3: [parsePytest],
};

function parserList(head) { return Object.prototype.hasOwnProperty.call(PARSERS, head) ? PARSERS[head] : []; }

function parseTestCommand(cmd) {
  const tokens = splitCommand(cmd);
  if (!tokens) return null;
  const rest = tokens.slice(1);
  for (const parse of parserList(tokens[0])) {
    const found = parse(rest);
    if (found) return found;
  }
  return null;
}

function formatNode(tests) { return [...prefixOf('node'), ...tests].join(' '); }
function formatVitest(tests) { return [...prefixOf('vitest'), ...tests].join(' '); }
function formatJest(tests) { return [...prefixOf('jest'), ...tests].join(' '); }
function formatPytest(tests) { return [...prefixOf('pytest'), ...tests].join(' '); }

function versionParts(version) { return String(version).split('.').map(Number); }

function nativeTypeScript(version) {
  const [major, minor] = versionParts(version);
  if (major === 22) return minor >= 18;
  return major > 23 || (major === 23 && minor >= 6);
}

// Opzioni di Node per i file .ts/.mts/.cts; delivery.cjs si carica solo se serve.
function tsFlags(files, nodeVersion) {
  const ts = files.filter((f) => TS_FILE.test(f));
  if (!ts.length) return [];
  const { nodeTypeScriptFlags } = require('./delivery.cjs');
  const features = { typescript: nativeTypeScript(nodeVersion) };
  return [...new Set(ts.flatMap((f) => nodeTypeScriptFlags(f, features, nodeVersion)))];
}

function nodeRun(tests, nodeVersion) { return [...tsFlags(tests, nodeVersion), '--test', ...tests]; }
function vitestRun(tests) { return [...argsPrefix('vitest'), ...tests]; }
function jestRun(tests) { return [...argsPrefix('jest'), ...tests]; }
function pytestRun(tests) { return [...argsPrefix('pytest'), ...tests]; }

const PY_TEST_FILE = /(^|\/)(test_[^/]*\.py|[^/]*_test\.py|conftest\.py)$/;
const PY_TEST_DIR = /(^|\/)tests?\//;

function isPythonTest(file) { return PY_TEST_FILE.test(file) || PY_TEST_DIR.test(file); }

// Primo componente del percorso, oppure il nome del modulo senza .py se sta nella radice.
function pythonTop(file) {
  const parts = file.split('/');
  return parts.length > 1 ? parts[0] : parts[0].replace(/\.py$/, '');
}

function pythonSources(sources) {
  const files = sources.map((s) => String(s).replace(/\\/g, '/').replace(/^\.\//, ''));
  return [...new Set(files.filter((f) => !isPythonTest(f)).map(pythonTop))].sort().join(',');
}

const PY_VENVS = ['.venv/bin/python', 'venv/bin/python', '.venv/Scripts/python.exe', 'venv/Scripts/python.exe'];

// Interprete del progetto: venv trovato (percorso relativo con /), altrimenti python3 o python.
function pythonFor(root, platform = process.platform) {
  const found = PY_VENVS.find((rel) => fs.existsSync(path.join(root, ...rel.split('/'))));
  if (found) return found;
  return platform === 'win32' ? 'python' : 'python3';
}

function nodeCoverage(tests, sources, root, nodeVersion) {
  return [
    ...tsFlags([...tests, ...sources], nodeVersion), '--test', '--experimental-test-coverage',
    '--test-reporter=lcov', '--test-reporter-destination=coverage/lcov.info', ...tests,
  ];
}

function pytestCoverage(tests, sources, root, nodeVersion, dataFile) {
  return {
    run: ['-m', 'coverage', 'run', `--data-file=${dataFile}`, `--source=${pythonSources(sources)}`, ...pytestRun(tests)],
    lcov: ['-m', 'coverage', 'lcov', `--data-file=${dataFile}`, '-o', 'target/coverage/python/lcov.info'],
  };
}

function installed(root, pkg) { return fs.existsSync(path.join(root, 'node_modules', ...pkg.split('/'))); }

function vitestProvider(root) {
  return installed(root, '@vitest/coverage-istanbul') && !installed(root, '@vitest/coverage-v8')
    ? ['--coverage.provider=istanbul'] : [];
}

function vitestCoverage(tests, sources, root) {
  return [
    ...vitestRun(tests), '--coverage.enabled', '--coverage.reporter=lcovonly', '--coverage.reportsDirectory=coverage',
    ...sources.map((s) => `--coverage.include=${s}`), ...vitestProvider(root),
  ];
}

function jestCoverage(tests, sources) {
  return [
    ...jestRun(tests), '--coverage', '--coverageReporters=lcovonly', '--coverageDirectory=coverage',
    ...sources.map((s) => `--collectCoverageFrom=${s}`),
  ];
}

function nodeTooOld(version) {
  const [major, minor] = versionParts(version);
  return major < 22 || (major === 22 && minor < 6);
}

function nodePrereqs(root, opts) {
  const files = opts.files || [];
  const out = [];
  const version = opts.nodeVersion || process.versions.node;
  if (files.some((f) => TS_FILE.test(f)) && nodeTooOld(version)) out.push(`Node ${version} non esegue TypeScript: serve Node >= 22.6`);
  if (files.some((f) => /\.tsx$/i.test(f))) out.push('node --test non esegue .tsx: usa vitest o jest');
  return out;
}

function vitestPrereqs(root, opts) {
  const out = [];
  const bin = rules.RUNNERS.vitest.bin;
  if (!fs.existsSync(path.join(root, ...bin.split('/')))) {
    out.push(`vitest non trovato: manca ${bin} nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)`);
  }
  const hasCoverage = installed(root, '@vitest/coverage-v8') || installed(root, '@vitest/coverage-istanbul');
  if (opts.coverage && !hasCoverage) {
    out.push('copertura vitest non disponibile: serve @vitest/coverage-v8 o @vitest/coverage-istanbul nel progetto (Caronte non installa dipendenze)');
  }
  return out;
}

function jestPrereqs(root) {
  const bin = rules.RUNNERS.jest.bin;
  if (fs.existsSync(path.join(root, ...bin.split('/')))) return [];
  return [`jest non trovato: manca ${bin} nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)`];
}

function pytestPrereqs() { return []; }

// La differenza tra runner sta in questa tabella di funzioni con nome.
const RUNNERS = {
  node: { format: formatNode, run: nodeRun, coverage: nodeCoverage, prereqs: nodePrereqs, pkg: rules.RUNNERS.node.pkg },
  vitest: { format: formatVitest, run: vitestRun, coverage: vitestCoverage, prereqs: vitestPrereqs, pkg: rules.RUNNERS.vitest.pkg },
  jest: { format: formatJest, run: jestRun, coverage: jestCoverage, prereqs: jestPrereqs, pkg: rules.RUNNERS.jest.pkg },
  pytest: { format: formatPytest, run: pytestRun, coverage: pytestCoverage, prereqs: pytestPrereqs, pkg: rules.RUNNERS.pytest.pkg, exec: pythonFor },
};
const RUNNER_NAMES = Object.keys(rules.RUNNERS);

function entry(runner) {
  if (!Object.prototype.hasOwnProperty.call(RUNNERS, runner)) throw new Error(`runner non registrato: ${runner}`);
  return RUNNERS[runner];
}

function formatTestCommand(runner, tests) { return entry(runner).format(tests); }
function runArgs(runner, tests, nodeVersion) { return entry(runner).run(tests, nodeVersion); }
function executable(runner, root, platform = process.platform) {
  const e = entry(runner);
  return e.exec ? e.exec(root, platform) : process.execPath;
}
function coverageArgs(runner, tests, sources, root, nodeVersion, dataFile) {
  return entry(runner).coverage(tests, sources, root, nodeVersion, dataFile);
}
function missingPrereqs(root, runner, opts = {}) { return entry(runner).prereqs(root, opts); }

function runnerVersion(root, runner) {
  const pkg = entry(runner).pkg;
  if (!pkg) return null;
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', pkg, 'package.json'), 'utf8'));
    return typeof data.version === 'string' ? data.version : null;
  } catch { return null; }
}

function bailCommand(runner, tests) {
  const option = runner === 'node' ? [] : [`--runner=${runner}`];
  return [BAIL, ...option, ...tests].join(' ');
}

module.exports = {
  parseTestCommand, formatTestCommand, runArgs, coverageArgs, missingPrereqs, runnerVersion, bailCommand, RUNNER_NAMES,
  executable, pythonSources,
};
