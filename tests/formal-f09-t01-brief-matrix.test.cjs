const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROWS, evaluate, BASE } = require('./fixtures/formal/f09-t01-generate.cjs');

// La fixture è generata dalla base a5e3d1c (mai scritta a mano); il test non richiede la base Git a runtime.
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'formal', 'f09-t01-decisions.json'), 'utf8'));
const kit = path.resolve(__dirname, '..');

const HOST_DENY = 'Operazione protetta negata: host e verificatore non separati dal worker.';
const COORDINATOR_DENY = "Il coordinatore non usa mcp__ptc__ptc_run: con Bash la misura non mostra vantaggio. Delega l'aggregazione (icm_summary, file_stats, multi_grep) a ricerca-haiku (ROUTING: ricerca) oppure usa Read, Grep o Glob.";
// Righe esplicite: la guardia host precede anche i dinieghi storici PR 24.
const REVOCATI = new Map([
  ['E:ricerca-haiku:ptc_run', HOST_DENY],
  ['E:ricerca-haiku:ptc_validate', HOST_DENY],
  ['E:Explore:ptc_run', HOST_DENY],
  ['E:Explore:ptc_validate', HOST_DENY],
  ['E:decisione-opus:ptc_run', HOST_DENY],
  ['E:decisione-opus:ptc_validate', HOST_DENY],
  ['E:implementazione-sonnet:ptc_run', HOST_DENY],
  ['E:implementazione-sonnet:ptc_validate', HOST_DENY],
  ['E:implementazione-haiku:ptc_run', HOST_DENY],
  ['E:implementazione-haiku:ptc_validate', HOST_DENY],
  ['E:ecc-tdd-guide:ptc_run', HOST_DENY],
  ['E:ecc-tdd-guide:ptc_validate', HOST_DENY],
  ['E:ecc-build-error-resolver:ptc_run', HOST_DENY],
  ['E:ecc-build-error-resolver:ptc_validate', HOST_DENY],
  ['E:ecc-java-build-resolver:ptc_run', HOST_DENY],
  ['E:ecc-java-build-resolver:ptc_validate', HOST_DENY],
  ['E:general-purpose:ptc_run', HOST_DENY],
  ['E:general-purpose:ptc_validate', HOST_DENY],
  ['B:ptc_run:reads0', COORDINATOR_DENY],
]);

// Righe della base negate che ora risultano permesse, e permessi revocati.
function compare(baseRows, current) {
  const loosened = [], revoked = [];
  for (const row of baseRows) {
    const now = current.get(row.id)?.decisione;
    assert.ok(now === 'allow' || now === 'deny', 'decisione corrente mancante o non valida: ' + row.id);
    if (row.decisione === 'deny' && now === 'allow') loosened.push(row.id);
    if (row.decisione === 'allow' && now === 'deny') revoked.push(row.id);
  }
  return { loosened, revoked };
}
let cached;
function currentDecisions() {
  cached ??= new Map(ROWS.map(row => [row.id, evaluate(kit, row)]));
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
  for (const [id, motivo] of REVOCATI) assert.equal(currentDecisions().get(id).motivo, motivo, id);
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
  const now = new Map([['a', { decisione:'allow' }], ['b', { decisione:'deny' }], ['c', { decisione:'deny' }], ['d', { decisione:'allow' }]]);
  assert.deepEqual(compare(base, now), { loosened: ['a'], revoked: ['b'] });
  assert.deepEqual(compare(base, new Map(base.map(r => [r.id, { decisione:r.decisione }]))), { loosened: [], revoked: [] });
  assert.throws(() => compare(base, new Map()), /decisione corrente mancante/);
});
