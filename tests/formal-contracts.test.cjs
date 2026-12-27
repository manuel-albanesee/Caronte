'use strict';
// Test dei contratti formali: decide, compose e validateGrant.
const test = require('node:test');
const assert = require('node:assert/strict');
const { decide, compose, validateGrant } = require('../.claude/routing/formal/contracts.cjs');
const { resolvePolicy } = require('../.claude/routing/formal/config.cjs');

const GOOD = resolvePolicy({ ok: true, value: { schemaVersion: 1 } }, null);
const ALLOW = { effect: 'allow', ruleId: 'R-OK', reasonCode: 'FV_OK' };
const IDENTITY = { effect: 'deny', ruleId: 'R-ID-01', reasonCode: 'FV_IDENTITY' };
const snapshot = { policy: GOOD };

test('decide: sessione e agente presenti danno allow', () => {
  assert.deepEqual(decide(snapshot, { session: 's', agent: 'a' }), ALLOW);
  assert.deepEqual(decide(snapshot, { session: ' s ', agent: ' a ' }), ALLOW);
});

test('decide: policy mancante o senza diagnosi dà indeterminate', () => {
  const unknown = { effect: 'indeterminate', ruleId: 'R-POL-00', reasonCode: 'FV_POLICY_UNKNOWN' };
  const request = { session: 's', agent: 'a' };
  for (const input of [undefined, null, {}, { policy: null }, { policy: {} }, { policy: { diagnostics: 'x' } }, { policy: { diagnostics: {} } }]) {
    assert.deepEqual(decide(input, request), unknown);
    assert.deepEqual(decide(input, undefined), unknown);
  }
});

test('decide: la prima diagnosi bloccante dà deny, FV_CONFIG_LOOSER no', () => {
  const request = { session: 's', agent: 'a' };
  const deny = code => ({ effect: 'deny', ruleId: 'R-POL-01', reasonCode: code });
  const withDiagnostics = diagnostics => decide({ policy: { diagnostics } }, request);
  assert.deepEqual(withDiagnostics([{ code: 'FV_CONFIG_LOOSER' }]), ALLOW);
  assert.deepEqual(withDiagnostics([{ code: 'FV_CONFIG_LOOSER' }, { code: 'FV_CONFIG_LOOSER' }]), ALLOW);
  assert.deepEqual(withDiagnostics([]), ALLOW);
  assert.deepEqual(withDiagnostics([{ code: 'FV_CONFIG_LOOSER' }, { code: 'FV_CONFIG_PARSE' }]), deny('FV_CONFIG_PARSE'));
  assert.deepEqual(withDiagnostics([{ code: 'FV_CONFIG_TYPE' }, { code: 'FV_CONFIG_RANGE' }]), deny('FV_CONFIG_TYPE'));
  assert.deepEqual(withDiagnostics([{ code: 'FV_POLICY_MISSING' }]), deny('FV_POLICY_MISSING'));
  // La diagnosi di policy ha la precedenza sull'identità.
  assert.deepEqual(decide({ policy: { diagnostics: [{ code: 'FV_CONFIG_RANGE' }] } }, {}), deny('FV_CONFIG_RANGE'));
});

// Identità non valide: sessione e agente.
const BAD = [['mancante', undefined], ['vuota', ''], ['di soli spazi', '  '], ['con tab e a capo', '\t\n'], ['null', null],
  ['numero', 5], ['booleano', true], ['array', ['a']], ['oggetto', { a: 1 }]];
for (const [label, value] of BAD) {
  test(`F02 T02: identità mancante o vuota, sessione ${label}`, () => {
    const request = value === undefined ? { agent: 'a' } : { session: value, agent: 'a' };
    for (let i = 0; i < 3; i += 1) {
      assert.deepEqual(decide(snapshot, request), IDENTITY);
      assert.deepEqual(compose('allow', 'deny', 'observe'), { final: 'allow', divergence: true });
      assert.deepEqual(compose('allow', 'deny', 'enforce'), { final: 'deny', divergence: true });
    }
  });
  test(`F02 T02: identità mancante o vuota, agente ${label}`, () => {
    const request = value === undefined ? { session: 's' } : { session: 's', agent: value };
    assert.deepEqual(decide(snapshot, request), IDENTITY);
  });
}

test('F02 T02: identità mancante o vuota, richiesta assente o vuota', () => {
  for (const request of [undefined, null, {}, { session: '', agent: '' }, 'x', 5]) {
    assert.deepEqual(decide(snapshot, request), IDENTITY);
  }
  const decision = decide(snapshot, { session: 's' });
  assert.equal(compose('allow', decision.effect, 'observe').final, 'allow');
  assert.deepEqual(compose('allow', decision.effect, 'enforce'), { final: 'deny', divergence: true });
});

// Tabella completa: [storico, formale, modo, finale atteso, divergenza attesa].
const COMPOSE = [
  ['allow', 'allow', 'off', 'allow', false], ['allow', 'deny', 'off', 'allow', false], ['allow', 'indeterminate', 'off', 'allow', false],
  ['deny', 'allow', 'off', 'deny', false], ['deny', 'deny', 'off', 'deny', false], ['deny', 'indeterminate', 'off', 'deny', false],
  ['indeterminate', 'allow', 'off', 'deny', false], ['indeterminate', 'deny', 'off', 'deny', false], ['indeterminate', 'indeterminate', 'off', 'deny', false],
  ['allow', 'allow', 'observe', 'allow', false], ['allow', 'deny', 'observe', 'allow', true], ['allow', 'indeterminate', 'observe', 'allow', true],
  ['deny', 'allow', 'observe', 'deny', true], ['deny', 'deny', 'observe', 'deny', false], ['deny', 'indeterminate', 'observe', 'deny', false],
  ['indeterminate', 'allow', 'observe', 'deny', true], ['indeterminate', 'deny', 'observe', 'deny', false], ['indeterminate', 'indeterminate', 'observe', 'deny', false],
  ['allow', 'allow', 'enforce', 'allow', false], ['allow', 'deny', 'enforce', 'deny', true], ['allow', 'indeterminate', 'enforce', 'deny', true],
  ['deny', 'allow', 'enforce', 'deny', true], ['deny', 'deny', 'enforce', 'deny', false], ['deny', 'indeterminate', 'enforce', 'deny', false],
  ['indeterminate', 'allow', 'enforce', 'deny', true], ['indeterminate', 'deny', 'enforce', 'deny', false], ['indeterminate', 'indeterminate', 'enforce', 'deny', false],
];
test('F09 T01: un diniego storico resta un diniego in ogni combinazione', () => {
  assert.equal(COMPOSE.length, 27);
  assert.equal(new Set(COMPOSE.map(row => row.slice(0, 3).join())).size, 27);
  for (const [historical, formal, mode, final, divergence] of COMPOSE) {
    const label = `${historical}/${formal}/${mode}`;
    assert.deepEqual(compose(historical, formal, mode), { final, divergence }, label);
    // Il diniego storico (e l'esito storico incerto) non diventa mai allow.
    if (historical !== 'allow') assert.equal(compose(historical, formal, mode).final, 'deny', label);
  }
});

const DIGEST = 'a'.repeat(64);
const ID = '123e4567-e89b-42d3-a456-426614174000';
const open = () => ({ schemaVersion: 2, id: ID, session: 's', generation: '0', revision: 0, phase: 'OPEN', requestId: 'r', requestDigest: DIGEST });
const bound = () => ({ ...open(), phase: 'BOUND', agent: 'a' });
const bad = (grant, field) => assert.deepEqual(validateGrant(grant), { ok: false, field });

test('validateGrant: casi validi OPEN e BOUND', () => {
  const grantOpen = open(), grantBound = bound();
  const first = validateGrant(grantOpen);
  assert.deepEqual(first, { ok: true, grant: open() });
  assert.equal(first.grant, grantOpen);
  assert.deepEqual(validateGrant(grantBound), { ok: true, grant: bound() });
  assert.equal(validateGrant({ ...open(), generation: '9'.repeat(19), revision: Number.MAX_SAFE_INTEGER }).ok, true);
  assert.equal(validateGrant({ ...open(), id: ID.toUpperCase() }).ok, false);
});

// Un caso non valido per ogni campo: [campo, valori].
const INVALID = {
  schemaVersion: [1, 3, '2', null, 2.5],
  id: ['', 'x', ID.toUpperCase(), ID + '0', ' ' + ID, ID.replace(/-/g, ''), 5, null],
  session: ['', '  ', '\t', 5, null, ['s']],
  generation: ['', '01', '-1', 1, 0, null, '1.5', 'a', ' 1', '1 ', '1'.repeat(20), '10000000000000000000'],
  revision: [-1, 1.5, '1', null, 2 ** 53, NaN, Infinity],
  phase: ['open', 'CLOSED', '', 1, null],
  requestId: ['', ' ', 5, null],
  requestDigest: ['', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), 5, null],
};
for (const [field, values] of Object.entries(INVALID)) {
  test(`validateGrant: ${field} non valido`, () => {
    for (const value of values) bad({ ...open(), [field]: value }, field);
    const missing = open();
    delete missing[field];
    bad(missing, field);
  });
}

test('validateGrant: generation ai bordi di 19 e 20 cifre', () => {
  for (const value of ['0', '1', '9', '10', '1' + '0'.repeat(18), '9'.repeat(19)]) {
    assert.equal(validateGrant({ ...open(), generation: value }).ok, true, value);
  }
  for (const value of ['00', '01', '-1', '1' + '0'.repeat(19), '9'.repeat(20), '9'.repeat(21)]) {
    bad({ ...open(), generation: value }, 'generation');
  }
  assert.equal('9'.repeat(19).length, 19);
});

test('validateGrant: revision ai bordi', () => {
  for (const value of [0, 1, Number.MAX_SAFE_INTEGER]) assert.equal(validateGrant({ ...open(), revision: value }).ok, true);
  for (const value of [-1, Number.MAX_SAFE_INTEGER + 1]) bad({ ...open(), revision: value }, 'revision');
});

test('validateGrant: oggetto non valido, campo estraneo e ordine dei controlli', () => {
  for (const value of [null, undefined, [], 'x', 5, true]) bad(value, '');
  bad({ ...open(), extra: 1 }, 'extra');
  bad({ ...bound(), extra: 1 }, 'extra');
  bad({ ...open(), extra: undefined }, 'extra');
  bad({ ...open(), agent: 'a', extra: 1 }, 'extra');
  bad({ ...open(), id: 'x', session: '' }, 'id');
  bad({ ...open(), session: '', generation: '01' }, 'session');
  bad({ ...open(), generation: '01', phase: 'X' }, 'generation');
  bad({ ...open(), extra: 1, requestId: '' }, 'requestId');
  bad({ ...open(), schemaVersion: 1, extra: 1 }, 'schemaVersion');
  bad({}, 'schemaVersion');
});

test('validateGrant: agent presente in OPEN, assente o vuoto in BOUND', () => {
  bad({ ...open(), agent: 'a' }, 'agent');
  bad({ ...open(), agent: '' }, 'agent');
  bad({ ...open(), agent: undefined }, 'agent');
  const withoutAgent = bound();
  delete withoutAgent.agent;
  bad(withoutAgent, 'agent');
  for (const value of ['', '  ', '\n', 5, null, undefined, ['a']]) bad({ ...bound(), agent: value }, 'agent');
  assert.equal(validateGrant({ ...bound(), agent: ' a ' }).ok, true);
});

test('compose: una modalità sconosciuta si comporta come enforce', () => {
  for (const historical of ['allow', 'deny', 'indeterminate']) {
    for (const formal of ['allow', 'deny', 'indeterminate']) {
      for (const mode of ['boh', '', undefined]) {
        assert.deepEqual(compose(historical, formal, mode), compose(historical, formal, 'enforce'), `${historical}/${formal}/${String(mode)}`);
      }
    }
  }
});
