'use strict';
// Proiezione limitata delle transizioni OPEN, BOUND e DRAINING di Lifecycle.tla.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const state = require('../.claude/routing/state.cjs');
function checkTrace(events) {
  let phase = 'IDLE', generation = null, revision = 0;
  for (const [index, e] of events.entries()) {
    const expected = phase === 'IDLE' ? 'OPEN' : phase === 'OPEN' ? 'BOUND' : phase === 'BOUND' ? 'DRAINING' : null;
    if (e.phase !== expected || (generation !== null && e.generation !== generation) || e.revision !== revision + 1)
      return { ok: false, index };
    phase = e.phase; generation = e.generation; revision = e.revision;
  }
  return { ok: true };
}
test('traccia runtime sotto lock rispetta ogni prefisso e rileva una mutazione', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm07-trace-'));
  try {
    const request = { id: '11111111-1111-4111-8111-111111111111', session: 's', requestId: 'r', requestDigest: 'a'.repeat(64) };
    const trace = [], capture = () => { const { phase, generation, revision } = state.readGrant(dir); trace.push({ phase, generation: generation === '1' ? 'g1' : 'other', revision }); assert.deepEqual(checkTrace(trace), { ok: true }); };
    const grant = state.authorize(dir, request, () => []); capture();
    const bound = state.bind(dir, grant, 'worker'); capture();
    state.revoke(dir); capture();
    assert.throws(() => state.bind(dir, bound, 'worker'), { code: 'FV_STALE' });
    const mutant = structuredClone(trace); mutant[1].revision++;
    assert.deepEqual(checkTrace(mutant), { ok: false, index: 1 });
    const afterRevoke = [...trace, { phase: 'BOUND', generation: 'g1', revision: 4 }];
    assert.deepEqual(checkTrace(afterRevoke), { ok: false, index: 3 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
