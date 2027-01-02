'use strict';
// Test della configurazione formale: parser rigoroso, schema, unione host/locale, digest, caricamento da disco.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../.claude/routing/formal/config.cjs');
const contracts = require('../.claude/routing/formal/contracts.cjs');

const { parseStrictJson, validateConfig, resolvePolicy, canonicalize, digestOf, policyDigest, loadPolicy, FIELDS } = config;
const DEFAULT_DIGEST = 'cd73c468b9b0f609feda8c6f3e7ecc9286cffde8cac88e46ca781b7ea1ee23e6';
const DEFAULTS = {
  schemaVersion: 1, mode: 'observe', requireIsolation: false, planner: 'required', solverTimeoutMs: 1500,
  maxTasks: 32, maxReplans: 2, lockWaitMs: 1000, drainTimeoutMs: 30000, budgetMode: 'report',
  budgetLimitTokens: 2000000, budgetSlots: 16, auditRetentionDays: 14,
};
const ok = value => ({ ok: true, value });
const hostDiag = (code, field) => ({ code, field, source: 'host' });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'formal-config-'));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const sized = bytes => {
  const head = '{"schemaVersion":1,"x":"', tail = '"}';
  return head + 'a'.repeat(bytes - head.length - tail.length) + tail;
};

// Casi F02 T02: testo della policy host, diagnosi attesa e codice di decisione.
const T02 = [
  ['JSON corrotto', '{"schemaVersion":1,', [hostDiag('FV_CONFIG_PARSE', '')], 'FV_CONFIG_PARSE'],
  ['versione futura', '{"schemaVersion":3}', [hostDiag('FV_CONFIG_VERSION', 'schemaVersion')], 'FV_CONFIG_VERSION'],
  ['chiave ripetuta al primo livello', '{"schemaVersion":1,"mode":"observe","mode":"enforce"}', [hostDiag('FV_CONFIG_DUPLICATE', 'mode')], 'FV_CONFIG_DUPLICATE'],
  ['chiave ripetuta annidata', '{"schemaVersion":1,"a":{"b":1,"b":2}}', [hostDiag('FV_CONFIG_DUPLICATE', 'a.b')], 'FV_CONFIG_DUPLICATE'],
  ['chiave ripetuta con escape', '{"schemaVersion":1,"mode":"observe","\\u006dode":"enforce"}', [hostDiag('FV_CONFIG_DUPLICATE', 'mode')], 'FV_CONFIG_DUPLICATE'],
  ['opzione sconosciuta', '{"schemaVersion":1,"planer":"required"}', [hostDiag('FV_CONFIG_UNKNOWN_KEY', 'planer')], 'FV_CONFIG_UNKNOWN_KEY'],
  ['opzione __proto__', '{"schemaVersion":1,"__proto__":{}}', [hostDiag('FV_CONFIG_UNKNOWN_KEY', '__proto__')], 'FV_CONFIG_UNKNOWN_KEY'],
  ['opzione toString', '{"schemaVersion":1,"toString":1}', [hostDiag('FV_CONFIG_UNKNOWN_KEY', 'toString')], 'FV_CONFIG_UNKNOWN_KEY'],
  ['planner off', '{"schemaVersion":1,"planner":"off"}', [hostDiag('FV_CONFIG_RANGE', 'planner')], 'FV_CONFIG_RANGE'],
];
for (const [name, text, diagnostics, code] of T02) {
  test(`F02 T02: ${name} in observe e in enforce`, () => {
    const request = { session: 's1', agent: 'a1' };
    const runs = [1, 2, 3].map(() => {
      const policy = resolvePolicy(parseStrictJson(text), null);
      const decision = contracts.decide({ policy }, request);
      return {
        diagnostics: policy.diagnostics,
        decision,
        observe: contracts.compose('allow', decision.effect, 'observe'),
        observeDeny: contracts.compose('deny', decision.effect, 'observe'),
        enforce: contracts.compose('allow', decision.effect, 'enforce'),
      };
    });
    for (const run of runs) {
      assert.deepEqual(run.diagnostics, diagnostics);
      assert.deepEqual(run.decision, { effect: 'deny', ruleId: 'R-POL-01', reasonCode: code });
      assert.deepEqual(run.observe, { final: 'allow', divergence: true });
      assert.deepEqual(run.observeDeny, { final: 'deny', divergence: false });
      assert.deepEqual(run.enforce, { final: 'deny', divergence: true });
    }
    assert.deepEqual(runs[1], runs[0]);
    assert.deepEqual(runs[2], runs[0]);
  });
}

test('F02 T02: una policy host non valida lascia i valori predefiniti', () => {
  const policy = resolvePolicy(parseStrictJson('{"schemaVersion":1,"mode":"enforce","planer":1}'), null);
  assert.deepEqual(policy.effective, { ...DEFAULTS, mode: 'enforce' });
  assert.deepEqual(policy.source, { host: 'non valida', local: 'assente' });
});

test('parseStrictJson: graffe, due punti e virgolette escaped nelle stringhe non confondono il parser', () => {
  const text = '{"schemaVersion":1,"note":"a{b}:c\\"d,e[","k:{":"v","arr":["x:y","{"]}';
  assert.deepEqual(parseStrictJson(text), ok({ schemaVersion: 1, note: 'a{b}:c"d,e[', 'k:{': 'v', arr: ['x:y', '{'] }));
  assert.deepEqual(parseStrictJson('{"a":"\\"k\\":1","k":2}'), ok({ a: '"k":1', k: 2 }));
  assert.deepEqual(parseStrictJson('{"a{":1,"a{":2}'), { ok: false, code: 'FV_CONFIG_DUPLICATE', path: 'a{' });
  assert.deepEqual(parseStrictJson('{"a":{"x":1},"b":{"x":2}}'), ok({ a: { x: 1 }, b: { x: 2 } }));
  assert.deepEqual(parseStrictJson('{"a":[{"x":1},{"x":2}]}'), ok({ a: [{ x: 1 }, { x: 2 }] }));
  assert.deepEqual(parseStrictJson('{"a":{"x":1},"a2":{"x":1},"x":3}'), ok({ a: { x: 1 }, a2: { x: 1 }, x: 3 }));
});

test('parseStrictJson: chiavi ripetute in oggetti dentro array e dopo un oggetto chiuso', () => {
  assert.deepEqual(parseStrictJson('{"a":[{"x":1,"x":2}]}'), { ok: false, code: 'FV_CONFIG_DUPLICATE', path: 'a..x' });
  assert.deepEqual(parseStrictJson('{"a":{"x":1},"a":2}'), { ok: false, code: 'FV_CONFIG_DUPLICATE', path: 'a' });
  assert.deepEqual(parseStrictJson('{"a":{"x":1},"b":{"x":1},"b2":3}').ok, true);
});

test('parseStrictJson: limite di 65536 byte', () => {
  assert.equal(Buffer.byteLength(sized(65536)), 65536);
  assert.equal(parseStrictJson(sized(65536)).ok, true);
  assert.deepEqual(parseStrictJson(sized(65537)), { ok: false, code: 'FV_CONFIG_LIMIT', path: '' });
  assert.equal(parseStrictJson(sized(65535)).ok, true);
  // I byte contano, non i caratteri: "è" ne vale due.
  const multi = '{"x":"' + 'è'.repeat(32764) + '"}';
  assert.equal(Buffer.byteLength(multi), 65536);
  assert.equal(parseStrictJson('{"x":"' + 'è'.repeat(32765) + '"}').code, 'FV_CONFIG_LIMIT');
  assert.equal(parseStrictJson('{"x":"' + 'è'.repeat(32764) + '"}').ok, true);
  assert.deepEqual(parseStrictJson('{"a":1}', { maxBytes: 7 }), ok({ a: 1 }));
  assert.deepEqual(parseStrictJson('{"a":1}', { maxBytes: 6 }), { ok: false, code: 'FV_CONFIG_LIMIT', path: '' });
});

test('parseStrictJson: profondità 4 ammessa, 5 rifiutata, con oggetti e array', () => {
  assert.deepEqual(parseStrictJson('{"a":{"b":{"c":{"d":1}}}}').ok, true);
  assert.deepEqual(parseStrictJson('{"a":{"b":{"c":{"d":{}}}}}'), { ok: false, code: 'FV_CONFIG_LIMIT', path: 'a.b.c.d' });
  assert.deepEqual(parseStrictJson('[[[[1]]]]'), ok([[[[1]]]]));
  assert.deepEqual(parseStrictJson('[[[[[1]]]]]'), { ok: false, code: 'FV_CONFIG_LIMIT', path: '...' });
  assert.deepEqual(parseStrictJson('{"a":[{"b":[1]}]}'), ok({ a: [{ b: [1] }] }));
  assert.deepEqual(parseStrictJson('{"a":[{"b":[[1]]}]}'), { ok: false, code: 'FV_CONFIG_LIMIT', path: 'a..b.' });
  assert.deepEqual(parseStrictJson('[{"a":[{"b":1}]}]'), ok([{ a: [{ b: 1 }] }]));
  assert.deepEqual(parseStrictJson('{"a":{"b":1}}', { maxDepth: 2 }), ok({ a: { b: 1 } }));
  assert.deepEqual(parseStrictJson('{"a":{"b":{}}}', { maxDepth: 2 }), { ok: false, code: 'FV_CONFIG_LIMIT', path: 'a.b' });
});

test('parseStrictJson: ingressi non validi non lanciano', () => {
  for (const input of [undefined, null, 5, {}, Buffer.from('{}')]) {
    assert.deepEqual(parseStrictJson(input), { ok: false, code: 'FV_CONFIG_PARSE', path: '' });
  }
  for (const input of ['', '{', '{"a":}', "{'a':1}", '{"a":1,}', 'nope']) {
    assert.deepEqual(parseStrictJson(input), { ok: false, code: 'FV_CONFIG_PARSE', path: '' });
  }
  assert.deepEqual(parseStrictJson('5'), ok(5));
  assert.deepEqual(parseStrictJson('"x"'), ok('x'));
  assert.deepEqual(parseStrictJson('null'), ok(null));
  assert.deepEqual(parseStrictJson('{}'), ok({}));
});

// Tabella dei limiti: campo, min, max.
const INTEGERS = [
  ['solverTimeoutMs', 100, 60000], ['maxTasks', 1, 256], ['maxReplans', 0, 10], ['lockWaitMs', 0, 30000],
  ['drainTimeoutMs', 1000, 600000], ['auditRetentionDays', 1, 90], ['budgetLimitTokens', 10000, 50000000], ['budgetSlots', 1, 256],
];
test('validateConfig: bordi di ogni intero (min-1, min, max, max+1)', () => {
  for (const [name, min, max] of INTEGERS) {
    for (const [value, valid] of [[min - 1, false], [min, true], [max, true], [max + 1, false]]) {
      const result = validateConfig({ schemaVersion: 1, [name]: value });
      assert.deepEqual(result, valid
        ? { config: { [name]: value }, diagnostics: [] }
        : { config: {}, diagnostics: [{ code: 'FV_CONFIG_RANGE', field: name }] }, `${name}=${value}`);
    }
  }
  assert.deepEqual(Object.keys(FIELDS).sort(), Object.keys(DEFAULTS).filter(key => key !== 'schemaVersion').sort());
});

test('validateConfig: tipi errati e forma dell\'oggetto', () => {
  const types = [
    ['mode', 1], ['mode', null], ['mode', ['observe']], ['requireIsolation', 'true'], ['requireIsolation', 1],
    ['planner', true], ['maxTasks', '5'], ['maxTasks', 1.5], ['maxTasks', null], ['maxTasks', Infinity],
    ['maxTasks', 2 ** 53], ['budgetMode', false], ['auditRetentionDays', '14'], ['budgetLimitTokens', '100000'], ['budgetSlots', 1.5],
  ];
  for (const [name, value] of types) {
    assert.deepEqual(validateConfig({ schemaVersion: 1, [name]: value }), { config: {}, diagnostics: [{ code: 'FV_CONFIG_TYPE', field: name }] }, `${name}=${String(value)}`);
  }
  for (const input of [null, undefined, [], 'x', 5, true]) {
    assert.deepEqual(validateConfig(input), { config: {}, diagnostics: [{ code: 'FV_CONFIG_TYPE', field: '' }] });
  }
  for (const input of [{}, { schemaVersion: '1' }, { schemaVersion: 0 }, { schemaVersion: 1.5 }, { schemaVersion: 3 }]) {
    assert.deepEqual(validateConfig(input), { config: {}, diagnostics: [{ code: 'FV_CONFIG_VERSION', field: 'schemaVersion' }] });
  }
  assert.deepEqual(validateConfig({ schemaVersion: 1 }), { config: {}, diagnostics: [] });
});

test('validateConfig: valori validi di enum e boolean, scarti multipli in ordine', () => {
  for (const [name, value] of [['mode', 'off'], ['mode', 'observe'], ['mode', 'enforce'], ['requireIsolation', true], ['requireIsolation', false],
    ['planner', 'required'], ['budgetMode', 'report'], ['budgetMode', 'reserve']]) {
    assert.deepEqual(validateConfig({ schemaVersion: 1, [name]: value }), { config: { [name]: value }, diagnostics: [] });
  }
  for (const [name, value] of [['mode', 'ENFORCE'], ['mode', ''], ['budgetMode', 'none'], ['planner', 'off']]) {
    assert.deepEqual(validateConfig({ schemaVersion: 1, [name]: value }), { config: {}, diagnostics: [{ code: 'FV_CONFIG_RANGE', field: name }] });
  }
  assert.deepEqual(validateConfig({ schemaVersion: 1, mode: 'enforce', zzz: 1, maxTasks: 0, lockWaitMs: 5 }), {
    config: { mode: 'enforce', lockWaitMs: 5 },
    diagnostics: [{ code: 'FV_CONFIG_UNKNOWN_KEY', field: 'zzz' }, { code: 'FV_CONFIG_RANGE', field: 'maxTasks' }],
  });
});

test('resolvePolicy: host e locale assenti usano i predefiniti con FV_POLICY_MISSING', () => {
  const result = resolvePolicy(null, null);
  assert.deepEqual(result.effective, DEFAULTS);
  assert.equal(result.digest, DEFAULT_DIGEST);
  assert.deepEqual(result.diagnostics, [{ code: 'FV_POLICY_MISSING', field: '', source: 'host' }]);
  assert.deepEqual(result.source, { host: 'assente', local: 'assente' });
});

test('resolvePolicy: host valido senza locale, nessuna diagnosi', () => {
  const result = resolvePolicy(ok({ schemaVersion: 1, mode: 'enforce', maxTasks: 10 }), null);
  assert.deepEqual(result.effective, { ...DEFAULTS, mode: 'enforce', maxTasks: 10 });
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.source, { host: 'valida', local: 'assente' });
  assert.equal(result.digest, policyDigest(result.effective, '1'));
  assert.equal(resolvePolicy(ok({ schemaVersion: 1 }), null, '2').digest, policyDigest(DEFAULTS, '2'));
  assert.notEqual(resolvePolicy(ok({ schemaVersion: 1 }), null, '2').digest, DEFAULT_DIGEST);
});

// Tabella host/locale per ogni tipo di campo: [campo, host, locale, effettivo, valore riportato all'host se più largo].
const MERGE = [
  ['mode', 'observe', 'enforce', 'enforce'], ['mode', 'enforce', 'observe', 'enforce', 'enforce'],
  ['mode', 'observe', 'off', 'observe', 'observe'], ['mode', 'off', 'observe', 'observe'],
  ['mode', 'observe', 'observe', 'observe'], ['mode', 'enforce', 'off', 'enforce', 'enforce'],
  ['requireIsolation', false, true, true], ['requireIsolation', true, false, true, true],
  ['requireIsolation', true, true, true], ['requireIsolation', false, false, false],
  ['budgetMode', 'report', 'reserve', 'reserve'], ['budgetMode', 'reserve', 'report', 'reserve', 'reserve'],
  ['budgetMode', 'reserve', 'reserve', 'reserve'],
  ['maxTasks', 10, 5, 5], ['maxTasks', 10, 11, 10, 10], ['maxTasks', 10, 10, 10],
  ['budgetLimitTokens', 100000, 50000, 50000], ['budgetLimitTokens', 100000, 200000, 100000, 100000], ['budgetLimitTokens', 100000, 100000, 100000],
  ['budgetSlots', 16, 8, 8], ['budgetSlots', 16, 32, 16, 16], ['budgetSlots', 16, 16, 16],
  ['auditRetentionDays', 30, 29, 29], ['auditRetentionDays', 30, 31, 30, 30],
  ['lockWaitMs', 0, 1, 0, 0], ['maxReplans', 5, 0, 0],
];
for (const [field, host, local, effective, used] of MERGE) {
  test(`resolvePolicy: ${field} host ${host} locale ${local}`, () => {
    const result = resolvePolicy(ok({ schemaVersion: 1, [field]: host }), ok({ schemaVersion: 1, [field]: local }));
    assert.equal(result.effective[field], effective);
    assert.deepEqual(result.diagnostics, used === undefined ? [] : [{ code: 'FV_CONFIG_LOOSER', field, source: 'locale', used }]);
    assert.deepEqual(result.source, { host: 'valida', local: 'valida' });
  });
}

test('resolvePolicy: il locale più largo dei predefiniti torna al predefinito quando l\'host non dice nulla', () => {
  const result = resolvePolicy(ok({ schemaVersion: 1 }), ok({ schemaVersion: 1, mode: 'off', maxTasks: 33, requireIsolation: false }));
  assert.deepEqual(result.effective, DEFAULTS);
  assert.deepEqual(result.diagnostics, [
    { code: 'FV_CONFIG_LOOSER', field: 'mode', source: 'locale', used: 'observe' },
    { code: 'FV_CONFIG_LOOSER', field: 'maxTasks', source: 'locale', used: 32 },
  ]);
  const stricter = resolvePolicy(ok({ schemaVersion: 1 }), ok({ schemaVersion: 1, mode: 'enforce', maxTasks: 1, requireIsolation: true }));
  assert.deepEqual(stricter.effective, { ...DEFAULTS, mode: 'enforce', maxTasks: 1, requireIsolation: true });
  assert.deepEqual(stricter.diagnostics, []);
});

test('resolvePolicy: il locale vale con host assente e le diagnosi hanno l\'ordine host, locale, mancante, più largo', () => {
  const result = resolvePolicy(null, ok({ schemaVersion: 1, mode: 'off', zzz: 1 }));
  assert.deepEqual(result.diagnostics, [
    { code: 'FV_CONFIG_UNKNOWN_KEY', field: 'zzz', source: 'locale' },
    { code: 'FV_POLICY_MISSING', field: '', source: 'host' },
    { code: 'FV_CONFIG_LOOSER', field: 'mode', source: 'locale', used: 'observe' },
  ]);
  assert.deepEqual(result.source, { host: 'assente', local: 'non valida' });
  const both = resolvePolicy(ok({ schemaVersion: 1, mode: 'x' }), { ok: false, code: 'FV_CONFIG_PARSE', path: '' });
  assert.deepEqual(both.diagnostics, [
    { code: 'FV_CONFIG_RANGE', field: 'mode', source: 'host' },
    { code: 'FV_CONFIG_PARSE', field: '', source: 'locale' },
  ]);
  assert.deepEqual(both.source, { host: 'non valida', local: 'non valida' });
});

test('resolvePolicy: un campo locale fuori limite è scartato e usa l\'host', () => {
  const result = resolvePolicy(ok({ schemaVersion: 1, maxTasks: 10 }), ok({ schemaVersion: 1, maxTasks: 0, mode: 'enforce' }));
  assert.equal(result.effective.maxTasks, 10);
  assert.equal(result.effective.mode, 'enforce');
  assert.deepEqual(result.diagnostics, [{ code: 'FV_CONFIG_RANGE', field: 'maxTasks', source: 'locale' }]);
});

test('canonicalize: vettori fissi', () => {
  assert.equal(canonicalize({ b: 1, a: [2, { d: null, c: 'x' }] }), '{"a":[2,{"c":"x","d":null}],"b":1}');
  assert.equal(canonicalize(null), 'null');
  assert.equal(canonicalize(true), 'true');
  assert.equal(canonicalize(1.5), '1.5');
  assert.equal(canonicalize('è"\n'), '"è\\"\\n"');
  assert.equal(canonicalize([]), '[]');
  assert.equal(canonicalize({}), '{}');
  assert.equal(canonicalize([3, 1, 2]), '[3,1,2]');
  assert.equal(canonicalize({ b: 1, B: 2, 10: 3, 9: 4 }), '{"10":3,"9":4,"B":2,"b":1}');
  assert.equal(canonicalize({ 'a"b': 1 }), '{"a\\"b":1}');
});

test('canonicalize: indipendente dall\'ordine delle chiavi, undefined lancia', () => {
  assert.equal(canonicalize({ a: 1, b: { x: 1, y: 2 } }), canonicalize({ b: { y: 2, x: 1 }, a: 1 }));
  assert.equal(digestOf({ a: 1, b: 2 }), digestOf({ b: 2, a: 1 }));
  assert.throws(() => canonicalize(undefined), TypeError);
  assert.throws(() => canonicalize({ a: undefined }), TypeError);
  assert.throws(() => canonicalize([undefined]), TypeError);
  assert.throws(() => canonicalize(() => 1), TypeError);
  assert.throws(() => canonicalize(Symbol('s')), TypeError);
});

test('policyDigest e digestOf: vettori sha256 fissi', () => {
  assert.equal(digestOf({ b: 1, a: [2] }), '63c9663de90ee828bbda6cd9acf02d0c653986c1ec25aa239920641edc9a1de5');
  assert.equal(policyDigest({ a: 1 }, '1'), '3c3d583d9d24073c8b62cd4712333b04c38861a311d19d9ee9ba327ccbb24836');
  assert.equal(policyDigest({ a: 1 }, '2'), '07bc1073e09c4abf046eadee0e91497108985f2fda63f08f0e2e1a686ce6dbb1');
  assert.equal(policyDigest(DEFAULTS, '1'), DEFAULT_DIGEST);
  const shuffled = Object.fromEntries(Object.entries(DEFAULTS).reverse());
  assert.equal(policyDigest(shuffled, '1'), DEFAULT_DIGEST);
  assert.equal(config.CONTROLS_VERSION, '1');
  assert.equal(config.MAX_BYTES, 65536);
  assert.equal(config.SCHEMA_VERSION, 1);
});

// loadPolicy: tutto in cartelle temporanee, con path.join.
function fixture() {
  const base = fs.realpathSync.native(tmp());
  const root = path.join(base, 'root'), outside = path.join(base, 'outside'), home = path.join(base, 'home');
  for (const dir of [root, outside, home]) fs.mkdirSync(dir);
  return { base, root, outside, home, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}
const HOST_JSON = '{"schemaVersion":1,"mode":"enforce","maxTasks":10}';

test('loadPolicy: file host fuori dal root tramite hostPath', () => {
  const f = fixture();
  try {
    const file = path.join(f.outside, 'policy.json');
    write(file, HOST_JSON);
    const result = loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.effective, { ...DEFAULTS, mode: 'enforce', maxTasks: 10 });
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.source, { host: 'valida', local: 'assente' });
    assert.equal(result.hostFile, file);
    assert.equal(result.digest, policyDigest(result.effective, '1'));
  } finally { f.cleanup(); }
});

test('loadPolicy: hostPath fiduciario o home, mai percorso da env', () => {
  const f = fixture();
  try {
    const viaPath = path.join(f.outside, 'a.json'), viaEnv = path.join(f.outside, 'b.json');
    const viaHome = path.join(f.home, '.caronte', 'formal', 'policy.json');
    write(viaPath, '{"schemaVersion":1,"maxTasks":1}');
    write(viaEnv, '{"schemaVersion":1,"maxTasks":2}');
    write(viaHome, '{"schemaVersion":1,"maxTasks":3}');
    const env = { CARONTE_FORMAL_POLICY: viaEnv };
    let result = loadPolicy({ hostPath: viaPath, root: f.root, env, home: f.home });
    assert.deepEqual([result.effective.maxTasks, result.hostFile], [1, viaPath]);
    result = loadPolicy({ root: f.root, env, home: f.home });
    assert.deepEqual([result.effective.maxTasks, result.hostFile], [3, viaHome]);
    result = loadPolicy({ root: f.root, env: {}, home: f.home });
    assert.deepEqual([result.effective.maxTasks, result.hostFile], [3, viaHome]);
    result = loadPolicy({ hostPath: '', root: f.root, env: { CARONTE_FORMAL_POLICY: '' }, home: f.home });
    assert.deepEqual([result.effective.maxTasks, result.hostFile], [3, viaHome]);
  } finally { f.cleanup(); }
});

test('loadPolicy: file host assente dà FV_POLICY_MISSING e riporta il percorso', () => {
  const f = fixture();
  try {
    const result = loadPolicy({ root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.effective, DEFAULTS);
    assert.deepEqual(result.diagnostics, [{ code: 'FV_POLICY_MISSING', field: '', source: 'host' }]);
    assert.deepEqual(result.source, { host: 'assente', local: 'assente' });
    assert.equal(result.hostFile, path.join(f.home, '.caronte', 'formal', 'policy.json'));
  } finally { f.cleanup(); }
});

test('loadPolicy: percorso relativo rifiutato con FV_IDENTITY', () => {
  const f = fixture();
  try {
    write(path.join(f.outside, 'policy.json'), HOST_JSON);
    for (const relative of [path.join('..', 'outside', 'policy.json'), 'policy.json']) {
      const result = loadPolicy({ hostPath: relative, root: f.root, env: {}, home: f.home });
      assert.deepEqual(result.diagnostics, [hostDiag('FV_IDENTITY', 'policy host')]);
      assert.deepEqual(result.source, { host: 'non valida', local: 'assente' });
      assert.deepEqual(result.effective, DEFAULTS);
      assert.equal(result.hostFile, relative);
    }
  } finally { f.cleanup(); }
});

test('loadPolicy: percorso dentro il root rifiutato, anche file assente e cartella "..foo"', () => {
  const f = fixture();
  try {
    const cases = [
      path.join(f.root, 'policy.json'),
      path.join(f.root, 'sub', 'policy.json'),
      path.join(f.root, '..foo', 'policy.json'),
    ];
    write(cases[0], HOST_JSON);
    write(cases[2], HOST_JSON);
    for (const file of [...cases, path.join(f.root, 'assente.json')]) {
      const result = loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home });
      assert.deepEqual(result.diagnostics, [hostDiag('FV_IDENTITY', 'policy host')], file);
      assert.deepEqual(result.effective, DEFAULTS);
    }
    // Un fratello con lo stesso prefisso del root è fuori dal root.
    const sibling = path.join(f.base, 'root2', 'policy.json');
    write(sibling, HOST_JSON);
    assert.equal(loadPolicy({ hostPath: sibling, root: f.root, env: {}, home: f.home }).effective.mode, 'enforce');
    // Una cartella fuori dal root il cui nome inizia con due punti non è il genitore.
    const dots = path.join(f.base, '..foo', 'policy.json');
    write(dots, HOST_JSON);
    assert.equal(loadPolicy({ hostPath: dots, root: f.root, env: {}, home: f.home }).effective.mode, 'enforce');
  } finally { f.cleanup(); }
});

test('loadPolicy: il link verso il root non aggira il divieto', () => {
  const f = fixture();
  try {
    write(path.join(f.root, 'policy.json'), HOST_JSON);
    const link = path.join(f.outside, 'link');
    fs.symlinkSync(f.root, link, 'junction');
    const result = loadPolicy({ hostPath: path.join(link, 'policy.json'), root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.diagnostics, [hostDiag('FV_IDENTITY', 'policy host')]);
    assert.deepEqual(result.effective, DEFAULTS);
  } finally { f.cleanup(); }
});

test('loadPolicy: una directory al posto del file dà FV_CONFIG_PARSE', () => {
  const f = fixture();
  try {
    const dir = path.join(f.outside, 'policy.json');
    fs.mkdirSync(dir);
    const result = loadPolicy({ hostPath: dir, root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.diagnostics, [hostDiag('FV_CONFIG_PARSE', '')]);
    assert.deepEqual(result.source, { host: 'non valida', local: 'assente' });
  } finally { f.cleanup(); }
});

test('loadPolicy: file host corrotto o con chiave doppia', () => {
  const f = fixture();
  try {
    const file = path.join(f.outside, 'policy.json');
    write(file, '{"schemaVersion":1,"mode":"off","mode":"off"}');
    const result = loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.diagnostics, [hostDiag('FV_CONFIG_DUPLICATE', 'mode')]);
    write(file, 'non json');
    assert.deepEqual(loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home }).diagnostics, [hostDiag('FV_CONFIG_PARSE', '')]);
  } finally { f.cleanup(); }
});

test('loadPolicy: locale letta da .claude/formal.local.json, più restrittiva applicata', () => {
  const f = fixture();
  try {
    const file = path.join(f.outside, 'policy.json');
    write(file, '{"schemaVersion":1,"mode":"observe","maxTasks":10}');
    write(path.join(f.root, '.claude', 'formal.local.json'), '{"schemaVersion":1,"mode":"enforce","maxTasks":20}');
    const result = loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.effective, { ...DEFAULTS, mode: 'enforce', maxTasks: 10 });
    assert.deepEqual(result.diagnostics, [{ code: 'FV_CONFIG_LOOSER', field: 'maxTasks', source: 'locale', used: 10 }]);
    assert.deepEqual(result.source, { host: 'valida', local: 'valida' });
    assert.equal(result.hostFile, file);
  } finally { f.cleanup(); }
});

test('loadPolicy: locale illeggibile o corrotta', () => {
  const f = fixture();
  try {
    const file = path.join(f.outside, 'policy.json');
    write(file, HOST_JSON);
    const local = path.join(f.root, '.claude', 'formal.local.json');
    write(local, '{');
    let result = loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.diagnostics, [{ code: 'FV_CONFIG_PARSE', field: '', source: 'locale' }]);
    assert.deepEqual(result.source, { host: 'valida', local: 'non valida' });
    fs.rmSync(local);
    fs.mkdirSync(local);
    result = loadPolicy({ hostPath: file, root: f.root, env: {}, home: f.home });
    assert.deepEqual(result.diagnostics, [{ code: 'FV_CONFIG_PARSE', field: '', source: 'locale' }]);
  } finally { f.cleanup(); }
});
