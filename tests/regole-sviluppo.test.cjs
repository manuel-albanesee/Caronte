'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');

const REGOLE = {
  'CLAUDE.md': read('CLAUDE.md'),
  'ub-mode SKILL.md': read('.claude', 'skills', 'ub-mode', 'SKILL.md'),
};

for (const [nome, t] of Object.entries(REGOLE)) {
  test(`${nome}: mutator sempre eseguito`, () => {
    assert.match(t, /sempre crapper e mutator/i);
    assert.match(t, /mutator non eseguito lascia aperto il controllo di qualit/i);
    assert.match(t, /--test-command/);
    assert.match(t, /--preserve-symlinks-main/);
    assert.match(t, /mutanti sopravvissuti/i);
  });

  test(`${nome}: worker Sonnet 5.5 medium dentro una fase ICM`, () => {
    assert.match(t, /Sonnet 5\.5 con effort medium/);
    assert.match(t, /sempre dentro una fase (della catena )?ICM/i);
    assert.match(t, /implementazione-sonnet/);
  });
}

test('GUIDA.md: regola di budget 1 lettura per invocazione', () => {
  const g = read('GUIDA.md');
  assert.match(g, /1 lettura (di budget )?per invocazione/i);
  assert.match(g, /`values`/);
  assert.match(g, /`concat`/);
  assert.match(g, /token-usage\.cjs/);
  assert.match(g, /token fatturati/i);
  assert.doesNotMatch(g, /chiamate interne contano 1 lettura ciascuna/i);
  assert.match(g, /Sonnet 5\.5 con effort medium/);
});
