'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Isolate from the developer's own Caronte installation.
delete process.env.CARONTE_PTC_MCP;
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'opus rule config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
const { install } = require('../install.cjs');

const kit = path.resolve(__dirname, '..');
const norm = (s) => s.replace(/\r\n/g, '\n');
const kitText = () => norm(fs.readFileSync(path.join(kit, 'CLAUDE.md'), 'utf8'));

function installedText(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opus rule-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  install(root, false, null, true);
  return norm(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'));
}

function checkOpusRule(text) {
  assert.match(text, /architetto-icm \(Opus\)/);
  assert.match(text, /sempre architetto-icm/i);
  assert.match(text, /decisione-opus/);
  assert.match(text, /sempre decisione-opus/i);
  assert.match(text, /BLOCCATO/);
  assert.match(text, /nemmeno se il profilo (manca|non è disponibile)/i);
  assert.doesNotMatch(text, /scriverli direttamente/);
  assert.doesNotMatch(text, /correggere i file \.icm/);
  assert.doesNotMatch(text, /Restano al coordinatore i file di controllo \(\.icm,/);
  assert.match(text, /icm\.cjs status\|gate\|check/);
}

function checkPtcRule(text) {
  assert.match(text, /mcp__ptc__ptc_run/);
  // Motivo: il benchmark A/B non ha confermato la soglia numerica; la regola e ora qualitativa.
  assert.doesNotMatch(text, /(>= ?5|almeno 5|oltre 5) letture|cinque o piu letture/i);
  assert.match(text, /aggregazion/i);
  assert.match(text, /CARONTE_PTC_MCP=off/);
  assert.match(text, /lookup singolo/i);
}

test('CLAUDE.md del kit: piano e catena ICM sempre scritti da Opus', () => {
  checkOpusRule(kitText());
});

test('CLAUDE.md del kit: PTC locale come regola di default', () => {
  checkPtcRule(kitText());
});

test('CLAUDE.md installato: regole Opus e PTC presenti', (t) => {
  const text = installedText(t);
  checkOpusRule(text);
  checkPtcRule(text);
});
