const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROWS, evaluate, BASE } = require('./fixtures/formal/f09-t01-generate.cjs');

// La fixture è generata dalla base a5e3d1c (mai scritta a mano); il test non richiede la base Git a runtime.
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'formal', 'f09-t01-decisions.json'), 'utf8'));
const kit = path.resolve(__dirname, '..');

const PR24_BASH = 'PR 24: PTC solo ai lettori senza Bash';
const PR24_SCOPE = 'PR 24: ptc_scope';
// Permessi della base revocati di proposito: id -> motivo. Qui, non nella fixture.
const REVOCATI = new Map([
  ...['implementazione-sonnet', 'implementazione-haiku', 'ecc-tdd-guide', 'ecc-build-error-resolver', 'ecc-java-build-resolver', 'general-purpose']
    .flatMap(type => ['ptc_run', 'ptc_validate'].map(tool => [`E:${type}:${tool}`, PR24_BASH])),
  ['B:ptc_run:reads0', PR24_SCOPE],
]);

// Righe della base negate che ora risultano permesse, e permessi revocati.
function compare(baseRows, current) {
  const loosened = [], revoked = [];
  for (const row of baseRows) {
    const now = current.get(row.id);
    if (row.decisione === 'deny' && now === 'allow') loosened.push(row.id);
    if (row.decisione === 'allow' && now === 'deny') revoked.push(row.id);
  }
  return { loosened, revoked };
}
let cached;
function currentDecisions() {
  cached ??= new Map(ROWS.map(row => [row.id, evaluate(kit, row).decisione]));
  return cached;
}

test('F09 T01: nessun diniego della base diventa permesso', () => {
  const { loosened } = compare(fixture.righe, currentDecisions());
  assert.deepEqual(loosened, []);
});

test('F09 T01: ogni permesso della base revocato ora è elencato con motivo', () => {
  const { revoked } = compare(fixture.righe, currentDecisions());
  const unexplained = revoked.filter(id => !REVOCATI.get(id));
  assert.deepEqual(unexplained, []);
});

test('F09 T01: ogni voce di REVOCATI è osservata davvero', () => {
  const { revoked } = compare(fixture.righe, currentDecisions());
  assert.deepEqual([...REVOCATI.keys()].filter(id => !revoked.includes(id)), []);
  for (const [id, motivo] of REVOCATI) assert.ok(motivo.startsWith('PR 24: '), id);
});

test('F09 T01: la fixture non è vuota e corrisponde alle righe', () => {
  assert.equal(fixture.base, BASE);
  const ids = fixture.righe.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length, 'id duplicati');
  assert.deepEqual([...ids].sort(), ROWS.map(r => r.id).sort());
  for (const ingresso of ['E', 'V', 'B']) {
    const rows = fixture.righe.filter(r => r.ingresso === ingresso);
    assert.ok(rows.some(r => r.decisione === 'allow'), 'nessun allow per ' + ingresso);
    assert.ok(rows.some(r => r.decisione === 'deny'), 'nessun deny per ' + ingresso);
  }
  for (const row of ROWS) assert.equal(fixture.righe.find(r => r.id === row.id).ingresso, row.ingresso, row.id);
});

test('F09 T01: il comparatore segnala un diniego diventato permesso sintetico', () => {
  const base = [{ id: 'a', decisione: 'deny' }, { id: 'b', decisione: 'allow' }, { id: 'c', decisione: 'deny' }, { id: 'd', decisione: 'allow' }];
  const now = new Map([['a', 'allow'], ['b', 'deny'], ['c', 'deny'], ['d', 'allow']]);
  assert.deepEqual(compare(base, now), { loosened: ['a'], revoked: ['b'] });
  assert.deepEqual(compare(base, new Map(base.map(r => [r.id, r.decisione]))), { loosened: [], revoked: [] });
});
