'use strict';
// Processo figlio: legge { toolsDir, root, files } da stdin e scrive i problemi su stdout.
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { RULES, TEST_OFF } = require('./eslint-rules.cjs');

const MODULE_FILES = ['**/*.js', '**/*.mjs', '**/*.jsx'];
const TS_FILES = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'];
// Equivalente in glob di TEST_FILE (la configurazione flat non accetta regex).
const TEST_GLOBS = [
  '**/test/**', '**/tests/**', '**/__tests__/**',
  '**/*.test.{js,mjs,cjs,jsx,ts,tsx,mts,cts}', '**/*.spec.{js,mjs,cjs,jsx,ts,tsx,mts,cts}',
];

function ruleLevels() {
  return Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, r.options ? ['warn', r.options] : 'warn']));
}

function testOffLevels() {
  return Object.fromEntries(Object.keys(TEST_OFF).map(id => [id, 'off']));
}

function language(sourceType, extra = {}) {
  return { ecmaVersion: 'latest', sourceType, ...extra };
}

function buildConfig(sonarjs, tsParser) {
  return [
    { plugins: { sonarjs }, rules: ruleLevels() },
    { files: MODULE_FILES, languageOptions: language('module') },
    { files: ['**/*.cjs'], languageOptions: language('commonjs') },
    { files: TS_FILES, languageOptions: language('module', { parser: tsParser }) },
    { files: TEST_GLOBS, rules: testOffLevels() },
  ];
}

function toFindings(filePath, messages) {
  return messages.map(m => ({
    path: filePath,
    ruleId: m.fatal || !m.ruleId ? 'fatal' : m.ruleId,
    line: m.line || 1,
    column: m.column || 1,
    message: m.message,
  }));
}

async function loadTools(toolsDir) {
  const req = createRequire(path.join(toolsDir, 'noop.cjs'));
  const sonarUrl = pathToFileURL(req.resolve('eslint-plugin-sonarjs')).href;
  const sonar = await import(sonarUrl);
  return { ESLint: req('eslint').ESLint, tsParser: req('@typescript-eslint/parser'), sonarjs: sonar.default };
}

async function lintAll(input) {
  const { ESLint, tsParser, sonarjs } = await loadTools(input.toolsDir);
  const eslint = new ESLint({
    cwd: input.root,
    overrideConfigFile: true,
    overrideConfig: buildConfig(sonarjs, tsParser),
    allowInlineConfig: false,
    ignore: false,
  });
  const out = [];
  for (const f of input.files) {
    const results = await eslint.lintText(f.text, { filePath: path.join(input.root, f.path) });
    for (const r of results) out.push(...toFindings(f.path, r.messages));
  }
  return out;
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', c => chunks.push(c));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

async function main() {
  const input = JSON.parse(await readStdin());
  const findings = await lintAll(input);
  process.stdout.write(JSON.stringify(findings), () => {});
}

module.exports = { buildConfig, toFindings, TEST_GLOBS };

if (require.main === module) {
  main().catch(e => {
    process.stderr.write(String(e && e.stack || e) + '\n');
    process.exitCode = 1;
  });
}
