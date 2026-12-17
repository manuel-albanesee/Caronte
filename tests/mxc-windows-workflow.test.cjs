'use strict';
// Verifica statica del workflow self-hosted con PSEC (righe/regex, senza dipendenze npm).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FILE = path.resolve(__dirname, '..', '.github', 'workflows', 'mxc-windows-psec.yml');
const MATRIX = '.icm/isolamento/05_ui_granulare/output/isolamento-001/matrix.json';

function load() {
  assert.ok(fs.existsSync(FILE), 'workflow mancante: .github/workflows/mxc-windows-psec.yml');
  return fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
}

test('trigger solo workflow_dispatch', () => {
  const y = load();
  const m = y.match(/^on:\s*\n((?:[ \t]+.*\n?|\n)*)/m) || y.match(/^on:\s*(\S+)\s*$/m);
  assert.ok(m, 'blocco on: mancante');
  assert.match(y, /^on:\s*(\n\s+workflow_dispatch:|\s*workflow_dispatch\s*$)/m);
  for (const bad of ['pull_request', 'pull_request_target', 'push', 'schedule']) {
    assert.doesNotMatch(y, new RegExp(`^\\s*${bad}\\s*:`, 'm'), `trigger vietato: ${bad}`);
  }
});

test('runs-on con label self-hosted, windows, psec', () => {
  const y = load();
  const m = y.match(/^\s*runs-on:\s*(.+)$/m);
  assert.ok(m, 'runs-on mancante');
  for (const l of ['self-hosted', 'windows', 'psec']) assert.match(m[1], new RegExp(l));
});

test('permessi minimi a livello workflow', () => {
  const y = load();
  assert.match(y, /^permissions:\s*\n\s+contents:\s*read\s*$/m);
  assert.doesNotMatch(y, /:\s*write\b/);
});

test('azioni richieste e versioni', () => {
  const y = load();
  for (const a of ['actions/checkout@v4', 'actions/setup-node@v4', 'actions/setup-dotnet@v4', 'actions/upload-artifact@v4']) {
    assert.ok(y.includes(a), `manca ${a}`);
  }
  assert.match(y, /node-version:\s*["']?24/);
  assert.match(y, /dotnet-version:\s*["']?10\.0\.x/);
});

test('esegue la sonda e verifica che non sia stata saltata', () => {
  const y = load();
  assert.ok(y.includes('node --test tests/mxc-probe.test.cjs'));
  assert.ok(y.includes(MATRIX), 'percorso matrix.json assente');
  assert.match(y, /exit 1/);
  assert.ok(y.includes('sonda saltata: PSEC non abilitato su questo runner'));
});

test('rimuove il matrix.json versionato prima della sonda e della verifica', () => {
  const y = load();
  const rm = y.search(/Remove-Item[^\n]*matrix\.json/);
  const probe = y.indexOf('node --test tests/mxc-probe.test.cjs');
  const verify = y.indexOf('sonda saltata: PSEC non abilitato');
  assert.ok(rm >= 0, 'manca Remove-Item di matrix.json');
  assert.match(y.slice(rm).split('\n')[0], /-Force/);
  assert.match(y.slice(rm).split('\n')[0], /-ErrorAction SilentlyContinue/);
  assert.ok(rm < probe, 'la rimozione deve precedere la sonda');
  assert.ok(rm < verify, 'la rimozione deve precedere la verifica');
});

test('upload artefatti con if: always() e timeout', () => {
  const y = load();
  assert.match(y, /if:\s*always\(\)[\s\S]*actions\/upload-artifact@v4|actions\/upload-artifact@v4[\s\S]*if:\s*always\(\)/);
  assert.match(y, /^\s*timeout-minutes:\s*\d+/m);
});

test('nessun segreto o token nel file', () => {
  const y = load();
  assert.doesNotMatch(y, /secrets\./i);
  assert.doesNotMatch(y, /\b(ghp_|github_pat_)\w+/);
  assert.doesNotMatch(y, /(token|password)\s*:/i);
});
