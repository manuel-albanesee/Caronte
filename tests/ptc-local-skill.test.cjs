'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SKILL = path.join(ROOT, '.claude', 'skills', 'ptc-locale', 'SKILL.md');
const RUNNER = path.join(ROOT, 'tools', 'ptc-local', 'ptc-local.cjs');
const { validatePlan } = require(RUNNER);

const text = () => fs.readFileSync(SKILL, 'utf8').replace(/\r\n/g, '\n');
const jsonBlocks = () => [...text().matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => m[1]);

test('la skill esiste con frontmatter valido', () => {
  assert.ok(fs.existsSync(SKILL), 'SKILL.md mancante');
  const m = text().match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'frontmatter mancante');
  const fm = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  assert.equal(fm.name, 'ptc-locale');
  assert.ok(fm.description && fm.description.length > 20, 'description assente');
});

test('contenuto: quando usarla, solo coordinatore, determinismo', () => {
  const t = text();
  assert.match(t, /solo (il )?coordinatore/i);
  assert.match(t, /almeno 5/);
  assert.match(t, /lookup singolo/i);
  assert.match(t, /--expect/);
  assert.match(t, /opt-in/i);
});

test('grammatica v2: values, concat e budget 1 lettura per invocazione', () => {
  const t = text();
  assert.match(t, /`values`/);
  assert.match(t, /`concat`/);
  assert.match(t, /1 lettura per invocazione/i);
  assert.doesNotMatch(t, /1 lettura (nel budget[^.]*)?per chiamata interna|Ogni chiamata interna costa 1 lettura/i);
  assert.doesNotMatch(t, /nessuna op(erazione)? di unione|non ha un'operazione che unisca/i);
  const blocks = jsonBlocks();
  assert.ok(blocks.some((b) => /"values"/.test(b) && /"each"/.test(b) && /"icmStatus"/.test(b)), 'esempio stato di piu run');
  assert.ok(blocks.some((b) => /"op": "concat"/.test(b)), 'esempio concat');
});

test('ogni blocco json e un piano valido (validatePlan)', () => {
  const blocks = jsonBlocks();
  assert.ok(blocks.length >= 1, 'serve almeno un esempio di piano');
  for (const b of blocks) assert.doesNotThrow(() => validatePlan(JSON.parse(b)));
});

test('ogni blocco json passa --validate via CLI', () => {
  for (const b of jsonBlocks()) {
    const r = spawnSync(process.execPath, [RUNNER, '--validate', '-'], { cwd: ROOT, input: b, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
});
