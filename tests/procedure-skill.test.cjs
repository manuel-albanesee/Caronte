'use strict';
// Procedure fisse (skill procedure): struttura dei passi (PS-02), costo fisso, richiami e ricerca FSR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openIndex, search } = require('../.claude/routing/skill-suggest.cjs');
const { makeIndex } = require('./helpers/fsr-index.cjs');

const ROOT = path.join(__dirname, '..');
const SKILLS = path.join(ROOT, '.claude', 'skills');
const text = (...rel) => fs.readFileSync(path.join(SKILLS, ...rel), 'utf8').replace(/\r\n/g, '\n');
const KINDS = ['bug-fix', 'feature', 'refactoring'];
const reference = kind => text('procedure', 'references', `${kind}.md`);

function frontmatter(source) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(source);
  assert.ok(m, 'frontmatter mancante');
  const field = k => (new RegExp(`^${k}: (.+)$`, 'm').exec(m[1]) || [])[1];
  return { name: field('name'), description: field('description'), disable: field('disable-model-invocation') };
}

// Problemi di una procedura: sezioni obbligatorie mancanti, meno di tre passi, passi senza Input, Uscita o Verifica.
function problems(source) {
  const out = [];
  for (const s of ['## Quando non usarla', '## Quando fermarsi']) if (!source.includes(s)) out.push(`manca «${s}»`);
  const steps = source.split(/^### /m).slice(1);
  if (steps.length < 3) out.push('meno di tre passi');
  for (const step of steps) {
    const title = step.split('\n')[0];
    for (const f of ['Input', 'Uscita', 'Verifica']) if (!new RegExp(`^- ${f}: \\S`, 'm').test(step)) out.push(`${title}: manca ${f}`);
  }
  return out;
}

test('ogni procedura ha passi con input, uscita e verifica e dice quando non usarla e quando fermarsi', () => {
  for (const k of KINDS) assert.deepEqual(problems(reference(k)), [], k);
});

test('PS-02: un passo senza uscita o senza verifica fa fallire il controllo', () => {
  for (const k of KINDS) {
    const source = reference(k);
    assert.match(problems(source.replace(/^- Uscita: .*\n/m, '')).join('\n'), /^P1 .*: manca Uscita$/m, k);
    assert.match(problems(source.replace(/^- Verifica: .*\n/m, '')).join('\n'), /^P1 .*: manca Verifica$/m, k);
  }
});

test('skill procedure: description breve, invocabile, rimandi alle tre procedure e alle regole esistenti', () => {
  const source = text('procedure', 'SKILL.md');
  const fm = frontmatter(source);
  assert.equal(fm.name, 'procedure');
  assert.equal(fm.disable, undefined, 'deve restare invocabile dal modello');
  assert.ok(Buffer.byteLength(fm.description) <= 400, 'costo fisso oltre 400 byte');
  assert.ok(!fm.description.includes(': '), 'due punti e spazio rendono non valido lo YAML');
  for (const k of KINDS) assert.match(source, new RegExp(`references/${k}\\.md`));
  for (const ref of [/CONSEGNA\.md/, /ICM\.md/, /ub-mode/]) assert.match(source, ref);
});

test('i rimandi delle procedure esistono: stop dopo due correzioni e principi di ub-mode', () => {
  assert.match(reference('bug-fix'), /«Stop dopo due correzioni fallite»/);
  const consegna = fs.readFileSync(path.join(ROOT, '.claude', 'routing', 'CONSEGNA.md'), 'utf8');
  for (const heading of [/^## Dopo la consegna$/m, /^### Stop dopo due correzioni fallite$/m]) assert.match(consegna.replace(/\r\n/g, '\n'), heading);
  for (const heading of [/^## Attack the Premise$/m, /^## Redesign From First Principles$/m]) assert.match(text('ub-mode', 'SKILL.md'), heading);
});

test('le procedure richiamano le regole senza duplicarle', () => {
  const all = [text('procedure', 'SKILL.md'), ...KINDS.map(reference)].join('\n');
  for (const dup of ['preserve-symlinks', 'CRAP<10', 'sidebarHashes', 'LAVORO_LEGGERO', 'ICM_SKIP']) assert.ok(!all.includes(dup), dup);
});

test('implementa rimanda alla skill procedure e resta nel coordinatore', () => {
  const source = text('implementa', 'SKILL.md');
  assert.match(source, /\.\.\/procedure\/SKILL\.md/);
  assert.match(source, /tramite Agent/);
});

test('FSR suggerisce procedure per richieste italiane e inglesi e non per le altre', () => {
  const { description } = frontmatter(text('procedure', 'SKILL.md'));
  const dir = makeIndex([{ name: 'procedure', description }]);
  const db = openIndex(dir);
  const names = q => search(db, q).map(h => h.name);
  try {
    for (const q of ['correggi il bug nel codice, il test del totale fallisce', 'aggiungi una nuova funzione di esportazione csv con i test',
      'fai un refactoring del modulo di routing senza cambiare il comportamento', 'fix the bug in the login code, the test fails',
      'add a new feature to the code for csv export', 'refactor the parser without changing behavior']) assert.ok(names(q).includes('procedure'), q);
    for (const q of ['postgres query optimization slow query', 'ciao come stai oggi', 'spiega il percorso leggero']) assert.ok(!names(q).includes('procedure'), q);
  } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
