'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');
const { main, plan } = require('../formal/gate.cjs');

const ROOT = path.join(__dirname, '..');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const OK_OUT = 'Model checking completed. No error has been found.\n10 states generated, 5 distinct states found, 0 states left on queue.';
const TOOLS = { java: 'java-finto', jar: 'tla.jar', z3: 'z3-finto' };

const entry = (file, test, difetto) => ({ file, test, ...(difetto ? { difetto } : {}) });
const prop = (titolo, tlc, z3, casi) => ({ titolo, tlc, z3, casi });

// Dati minimi: A1 con TLC e Z3, A2 che condivide il caso R
function fixture(findings = []) {
  const queries = [
    { id: 'qs', property: 'A1', kind: 'safety', expected: 'unsat', text: 'text-s' },
    { id: 'qm', property: 'A1', kind: 'mutation', expected: 'sat', text: 'text-m' },
  ];
  return {
    props: {
      version: 1, registry: 'x',
      properties: {
        A1: prop('uno', { regge: ['R'], mutanti: ['M'], raggiungibilita: ['P'] }, true, { T1: [entry('t.test.cjs', 'ok')] }),
        A2: prop('due', { regge: ['R', 'S'], mutanti: [], raggiungibilita: [] }, false, {}),
      },
    },
    findings,
    cases: [
      { id: 'R', module: 'R.tla', exit: 0, marker: 'No error has been found', tipo: 'regge' },
      { id: 'S', module: 'S.tla', exit: 0, marker: 'No error has been found', tipo: 'regge' },
      { id: 'P', module: 'P.tla', exit: 12, marker: 'Invariant violated', tipo: 'raggiungibilita' },
      { id: 'M', module: 'M.tla', exit: 12, marker: 'Invariant violated', tipo: 'mutante' },
    ],
    expected: queries.map((q) => ({ id: q.id, sha256: sha(q.text) })),
    queries,
  };
}

// Processo finto: risponde subito oppure resta appeso fino al kill
function fakeChild(reply, log) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = new EventEmitter();
  child.stdin.end = (input) => { log.input = input; };
  child.kill = () => { log.killed = true; child.emit('close', null); };
  setImmediate(() => {
    if (reply.hang) return;
    if (reply.error) return child.emit('error', reply.error);
    child.stdout.emit('data', reply.out);
    child.emit('close', reply.code);
  });
  return child;
}

// Spawn finto per TLC: `behave(kind, log)` può alterare la risposta
function makeSpawn(data, behave, calls) {
  return (cmd, args, opts) => {
    const log = { cmd, args, opts };
    calls.push(log);
    const id = args[args.indexOf('-config') + 1].replace('.cfg', '');
    const c = data.cases.find((x) => x.id === id);
    log.id = id;
    const base = c.exit === 0 ? { out: OK_OUT, code: 0 } : { out: c.marker, code: c.exit };
    return fakeChild({ ...base, ...behave('tlc', log) }, log);
  };
}

// Z3 finto: l'esito dipende dal testo ricevuto
function z3Spawn(data, calls, verdicts, tlc = () => ({})) {
  const inner = makeSpawn(data, tlc, calls);
  return (cmd, args, opts) => {
    if (cmd !== TOOLS.z3) return inner(cmd, args, opts);
    const log = { cmd, args, opts };
    calls.push(log);
    const child = fakeChild({ hang: true }, log);
    const origEnd = child.stdin.end;
    child.stdin.end = (input) => {
      origEnd(input);
      const r = verdicts(input);
      if (r.hang) return;
      child.stdout.emit('data', r.out);
      child.emit('close', 0);
    };
    return child;
  };
}

const verdictOf = (input) => ({ out: input === 'text-s' ? 'unsat' : 'sat' });
const passing = (lines = ['{"file":"t.test.cjs","name":"ok","status":"pass"}']) => async () => lines;

async function run(argv, over = {}, data = fixture()) {
  const out = [];
  const err = [];
  const writes = {};
  const calls = [];
  const deps = {
    load: () => data,
    tools: () => TOOLS,
    spawn: z3Spawn(data, calls, verdictOf),
    tests: passing(),
    write: (f, t) => { writes[f] = t; },
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    cwd: ROOT,
    ...over,
  };
  if (deps.tests === undefined) delete deps.tests;
  const exit = await main(argv, deps);
  return { exit, out, err, writes, calls };
}

test('tutto ok con --strict: exit 0 e proprietà verificate', async () => {
  const r = await run(['--strict']);
  assert.equal(r.exit, 0);
  assert.deepEqual(r.out, ['A1 verificata', 'A2 verificata', 'gate formale: 2/2 verificate, exit 0']);
});

test('mutante non scoperto: exit 1', async () => {
  const data = fixture();
  const spawn = z3Spawn(data, [], verdictOf, (k, l) => (l.id === 'M' ? { out: OK_OUT, code: 0 } : {}));
  const r = await run([], { spawn }, data);
  assert.equal(r.exit, 1);
  assert.match(r.out[0], /^A1 non verificata: mutanti non ok$/);
});

// Intercetta setTimeout registrando i ritardi; quelli lunghi vengono accorciati
function spyTimers(delays) {
  const orig = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => { delays.push(ms); return orig(fn, Math.min(ms, 20), ...a); };
  return () => { globalThis.setTimeout = orig; };
}

test('timeout TLC: kill diretto e exit 1', async () => {
  const data = fixture();
  const calls = [];
  const spawn = z3Spawn(data, calls, verdictOf, (k, l) => (l.id === 'S' ? { hang: true } : {}));
  const r = await run(['--timeout-tlc', '0.05', '--json', 'o.json'], { spawn }, data);
  assert.equal(r.exit, 1);
  assert.ok(calls.find((c) => c.id === 'S').killed);
  assert.match(r.out[1], /^A2 non verificata: modello non ok$/);
  const s = JSON.parse(r.writes['o.json']).properties[1].modello.casi.find((c) => c.id === 'S');
  assert.equal(s.reason, 'timeout');
});

test('Z3 unknown: exit 1', async () => {
  const data = fixture();
  const spawn = z3Spawn(data, [], (i) => (i === 'text-m' ? { out: 'unknown' } : verdictOf(i)));
  const r = await run(['--json', 'o.json'], { spawn }, data);
  assert.equal(r.exit, 1);
  const rep = JSON.parse(r.writes['o.json']);
  const q = rep.properties[0].mutanti.query[0];
  assert.equal(q.ok, false);
  assert.match(q.reason, /verdetto unknown atteso sat/);
});

test('caso fallito: coda nel JSON e riga di diagnosi su stdout', async () => {
  const data = fixture();
  const long = `${'x'.repeat(500)}FINE`;
  const spawn = z3Spawn(data, [], verdictOf, (k, l) => (l.id === 'M' ? { out: long, code: 150 } : {}));
  const r = await run(['--json', 'o.json'], { spawn }, data);
  const rep = JSON.parse(r.writes['o.json']);
  const [bad] = rep.properties[0].mutanti.casi;
  assert.equal(bad.coda.length, 400);
  assert.ok(bad.coda.endsWith('FINE'));
  const good = rep.properties[0].modello.casi[0];
  assert.equal('coda' in good, false);
  assert.ok(r.out.some((l) => /^ {2}A1 M: .+/.test(l)), r.out.join('|'));
  assert.equal(r.out.length, 4);
});

test('TLC: -Djava.io.tmpdir uguale alla metadir, prima degli altri argomenti', async () => {
  const r = await run([]);
  const tlc = r.calls.find((c) => c.id === 'R');
  assert.equal(tlc.args[0], `-Djava.io.tmpdir=${tlc.args[tlc.args.indexOf('-metadir') + 1]}`);
});

test('EPIPE su stdin: nessun crash e il gate prosegue', async () => {
  const data = fixture();
  const inner = z3Spawn(data, [], verdictOf);
  const spawn = (cmd, args, opts) => {
    const child = inner(cmd, args, opts);
    if (cmd === TOOLS.java) {
      const end = child.stdin.end;
      child.stdin.end = (i) => { end(i); child.stdin.emit('error', new Error('EPIPE')); };
    }
    return child;
  };
  const r = await run([], { spawn }, data);
  assert.equal(r.exit, 0);
});

test('timeout Z3: kill e exit 1', async () => {
  const data = fixture();
  const spawn = z3Spawn(data, [], (i) => (i === 'text-s' ? { hang: true } : verdictOf(i)));
  const delays = [];
  const restore = spyTimers(delays);
  let r;
  try {
    r = await run(['--timeout-z3', '1', '--timeout-tlc', '2', '--json', 'o.json'], { spawn }, data);
  } finally {
    restore();
  }
  assert.equal(r.exit, 1);
  assert.ok(delays.includes(6000), `timeout Z3 = z3*1000+5000: ${delays}`);
  assert.ok(delays.includes(2000), `timeout TLC = tlc*1000: ${delays}`);
  const q = JSON.parse(r.writes['o.json']).properties[0].modello.query[0];
  assert.equal(q.reason, 'timeout');
});

test('errore e chiusura sullo stesso processo: vale il primo evento, una sola volta', async () => {
  const data = fixture();
  const inner = z3Spawn(data, [], verdictOf);
  const spawn = (cmd, args, opts) => {
    const child = inner(cmd, args, opts);
    if (cmd === TOOLS.java) setImmediate(() => child.emit('error', new Error('tardivo')));
    return child;
  };
  const r = await run(['--json', 'o.json'], { spawn }, data);
  assert.equal(r.exit, 0);
  const rep = JSON.parse(r.writes['o.json']);
  const ms = rep.properties[0].modello.casi.map((c) => c.ms);
  assert.ok(ms.every((m) => m >= 0 && m < 5000), ms.join(','));
});

test('metadir e directory dei test rimosse anche se contengono file o sono già sparite', async () => {
  const data = fixture();
  const inner = z3Spawn(data, [], verdictOf);
  const dirs = [];
  const spawn = (cmd, args, opts) => {
    if (cmd === TOOLS.java) {
      const dir = args[args.indexOf('-metadir') + 1];
      dirs.push(dir);
      if (args.includes('R.cfg') || dirs.length === 1) fs.writeFileSync(path.join(dir, 'x.txt'), 'x');
      else fs.rmSync(dir, { recursive: true });
    }
    if (cmd === process.execPath) {
      const dest = args.find((a) => a.startsWith('--test-reporter-destination=')).split('=')[1];
      dirs.push(path.dirname(dest));
      fs.writeFileSync(dest, '{"file":"t.test.cjs","name":"ok","status":"pass"}\n');
      fs.writeFileSync(path.join(path.dirname(dest), 'extra.txt'), 'x');
    }
    return inner(cmd, args, opts);
  };
  await run([], { spawn, tests: undefined }, data);
  assert.ok(dirs.length >= 3);
  for (const d of dirs) assert.equal(fs.existsSync(d), false, d);
  const gone = (cmd, args, opts) => {
    if (cmd === process.execPath) fs.rmSync(path.dirname(args.find((x) => x.startsWith('--test-reporter-destination=')).split('=')[1]), { recursive: true });
    return inner(cmd, args, opts);
  };
  assert.equal((await run([], { spawn: gone, tests: undefined }, data)).exit, 1);
});

test('uscita predefinita: ogni riga termina con a capo su stdout', async () => {
  const data = fixture();
  const seen = [];
  const orig = process.stdout.write;
  process.stdout.write = function (s, ...a) {
    if (typeof s === 'string' && /^(A\d |gate formale)/.test(s)) return seen.push(s);
    return orig.call(this, s, ...a);
  };
  try {
    await main([], { load: () => data, tools: () => TOOLS, spawn: z3Spawn(data, [], verdictOf), tests: passing(), cwd: ROOT });
  } finally {
    process.stdout.write = orig;
  }
  assert.ok(seen.length >= 3);
  assert.ok(seen.every((l) => l.endsWith('\n') && !l.endsWith('\n\n')), JSON.stringify(seen));
});

test('sha della query alterato: exit 1 senza eseguire nulla', async () => {
  const data = fixture();
  data.queries[1].text = 'alterato';
  const r = await run([], {}, data);
  assert.equal(r.exit, 1);
  assert.deepEqual(r.err, ["testo della query qm diverso dall'atteso"]);
  assert.equal(r.calls.length, 0);
});

test('strumenti mancanti: exit 1 col messaggio', async () => {
  const r = await run([], { tools: () => { throw new Error('strumento mancante: z3'); } });
  assert.equal(r.exit, 1);
  assert.deepEqual(r.err, ['strumento mancante: z3']);
});

test('Java assente: exit 1 col messaggio', async () => {
  const r = await run([], { tools: () => { throw new Error('Java non trovato'); } });
  assert.equal(r.exit, 1);
  assert.match(r.err[0], /^Java/);
});

test('avvio fallito del processo: il caso non è ok', async () => {
  const data = fixture();
  const spawn = z3Spawn(data, [], verdictOf, (k, l) => (l.id === 'R' ? { error: new Error('ENOENT') } : {}));
  const r = await run([], { spawn }, data);
  assert.equal(r.exit, 1);
});

test('spawn che lancia eccezione: il caso non è ok', async () => {
  const r = await run([], { spawn: () => { throw new Error('boom'); } });
  assert.equal(r.exit, 1);
});

test('test saltato: non fatale senza --strict, fatale con --strict', async () => {
  const tests = passing(['{"file":"t.test.cjs","name":"ok","status":"skip"}']);
  const soft = await run([], { tests });
  assert.equal(soft.exit, 0);
  assert.match(soft.out[0], /test saltato: t\.test\.cjs :: ok/);
  const strict = await run(['--strict'], { tests });
  assert.equal(strict.exit, 1);
});

test('difetto aperto: non fatale senza --strict, fatale con --strict', async () => {
  const data = fixture([{ id: 'D1', proprieta: 'A1', stato: 'aperto' }]);
  const soft = await run([], {}, data);
  assert.equal(soft.exit, 0);
  assert.match(soft.out[0], /difetto aperto D1/);
  assert.equal((await run(['--strict'], {}, data)).exit, 1);
});

test('test citato assente o fallito: exit 1', async () => {
  assert.equal((await run([], { tests: passing([]) })).exit, 1);
  const failed = passing(['{"file":"t.test.cjs","name":"ok","status":"fail"}']);
  assert.equal((await run([], { tests: failed })).exit, 1);
});

test('riga del reporter non valida: errore fatale nel JSON', async () => {
  const r = await run(['--json', 'o.json'], { tests: passing(['non json']) });
  assert.equal(r.exit, 1);
  assert.equal(JSON.parse(r.writes['o.json']).esito.errori.length, 1);
  assert.ok(r.out.includes('risultati dei test non validi: riga non JSON: non json'));
});

test('riga del reporter lunga: nel log se ne vedono 300 caratteri', async () => {
  const r = await run([], { tests: passing(['x'.repeat(400)]) });
  assert.equal(r.out.find((l) => l.startsWith('risultati')), 'risultati dei test non validi: riga non JSON: ' + 'x'.repeat(300 - 'riga non JSON: '.length));
});

test('F99: exit 2 con proprietà ignota', async () => {
  const r = await run(['--property', 'F99']);
  assert.equal(r.exit, 2);
  assert.deepEqual(r.err, ['proprietà ignota: F99']);
});

test('--property A2 esegue solo i suoi casi, niente Z3 e niente test', async () => {
  let asked = 0;
  const r = await run(['--property', 'A2'], { tests: async () => { asked++; return []; } });
  assert.equal(r.exit, 0);
  assert.deepEqual(r.calls.map((c) => c.id).sort(), ['R', 'S']);
  assert.equal(asked, 0);
  assert.equal(r.out.length, 2);
});

test('un caso condiviso gira una sola volta', async () => {
  const r = await run([]);
  assert.equal(r.calls.filter((c) => c.id === 'R').length, 1);
  assert.deepEqual(plan(fixture().props, ['A1', 'A2']).cases, ['M', 'P', 'R', 'S']);
});

test('TLC: cwd formal/tla, nessuna shell, metadir rimossa; Z3 con testo su stdin', async () => {
  const r = await run([]);
  const tlc = r.calls.find((c) => c.id === 'R');
  assert.equal(tlc.cmd, TOOLS.java);
  assert.equal(tlc.opts.cwd, path.join(ROOT, 'formal', 'tla'));
  assert.equal(tlc.opts.windowsHide, true);
  assert.equal(tlc.opts.shell, undefined);
  assert.equal(fs.existsSync(tlc.args[tlc.args.indexOf('-metadir') + 1]), false);
  const z3 = r.calls.filter((c) => c.cmd === TOOLS.z3).map((c) => c.input).sort();
  assert.deepEqual(z3, ['text-m', 'text-s']);
});

test('formato JSON del report', async () => {
  const r = await run(['--strict', '--json', 'o.json']);
  const rep = JSON.parse(r.writes['o.json']);
  assert.deepEqual(Object.keys(rep), ['version', 'strict', 'tools', 'properties', 'esito']);
  assert.equal(rep.version, 1);
  assert.equal(rep.strict, true);
  assert.deepEqual(rep.tools, TOOLS);
  assert.deepEqual(rep.esito, { exit: 0, verificate: 2, totale: 2, errori: [] });
  const [a1] = rep.properties;
  assert.deepEqual(Object.keys(a1), ['id', 'stato', 'modello', 'mutanti', 'codice', 'motivi']);
  assert.deepEqual(a1.modello.casi.map((c) => c.id), ['R', 'P']);
  assert.deepEqual(a1.modello.query.map((q) => q.id), ['qs']);
  assert.deepEqual(a1.mutanti.casi.map((c) => c.id), ['M']);
  assert.deepEqual(a1.mutanti.query.map((q) => q.id), ['qm']);
  assert.deepEqual(Object.keys(a1.modello.casi[0]), ['id', 'ok', 'exit', 'ms', 'reason']);
});

test('argomenti errati: exit 2', async () => {
  for (const argv of [['--sconosciuto'], ['--json'], ['--timeout-tlc', 'x'], ['--timeout-z3', '0'], ['--property']]) {
    const r = await run(argv);
    assert.equal(r.exit, 2, argv.join(' '));
  }
  assert.match((await run(['--sconosciuto'])).err[0], /argomento ignoto: --sconosciuto/);
  assert.match((await run(['--json'])).err[0], /valore mancante per --json/);
});

test('properties.json malformato: exit 2', async () => {
  const bad = fixture();
  bad.props.version = 2;
  assert.equal((await run([], {}, bad)).exit, 2);
  const r = await run([], { load: () => { throw new Error('JSON rotto'); } });
  assert.deepEqual([r.exit, r.err], [2, ['JSON rotto']]);
});

test('--property accetta più id e ignora i vuoti', async () => {
  const r = await run(['--property', 'A2,,A1']);
  assert.deepEqual(r.out.slice(0, 2), ['A2 verificata', 'A1 verificata']);
});

test('plan: id ignoto, filtro nullo e proprietà z3', () => {
  const doc = fixture().props;
  assert.throws(() => plan(doc, ['F99']), /proprietà ignota: F99/);
  const all = plan(doc, null);
  assert.deepEqual([all.ids, all.z3], [['A1', 'A2'], ['A1']]);
});

test('test citati: reporter proprio, NODE_TEST_CONTEXT tolto, file temporaneo rimosso', async () => {
  const calls = [];
  process.env.NODE_TEST_CONTEXT = 'child-v8';
  let dest;
  const data = fixture();
  const inner = z3Spawn(data, calls, verdictOf);
  const spawn = (cmd, args, opts) => {
    if (cmd !== process.execPath) return inner(cmd, args, opts);
    dest = args.find((a) => a.startsWith('--test-reporter-destination=')).split('=')[1];
    fs.writeFileSync(dest, '{"file":"t.test.cjs","name":"ok","status":"pass"}\n\n');
    return fakeChild({ out: '', code: 0 }, { opts, args });
  };
  const seen = [];
  const wrapped = (cmd, args, opts) => { if (cmd === process.execPath) seen.push({ args, env: opts.env }); return spawn(cmd, args, opts); };
  try {
    const r = await run([], { spawn: wrapped, tests: undefined });
    assert.equal(r.exit, 0);
  } finally {
    delete process.env.NODE_TEST_CONTEXT;
  }
  assert.equal('NODE_TEST_CONTEXT' in seen[0].env, false);
  assert.ok(seen[0].args.includes('--test-reporter=./formal/test-reporter.cjs'));
  assert.ok(seen[0].args.includes('t.test.cjs'));
  assert.equal(fs.existsSync(dest), false);
});

test('senza file di risultati i test citati risultano assenti', async () => {
  const data = fixture();
  const inner = z3Spawn(data, [], verdictOf);
  const spawn = (cmd, args, opts) => (cmd === process.execPath ? fakeChild({ out: '', code: 1 }, {}) : inner(cmd, args, opts));
  const r = await run([], { spawn, tests: undefined }, data);
  assert.equal(r.exit, 1);
});

test('CLI: F99, argomento ignoto e strumenti mancanti con CARONTE_FORMAL_TOOLS inesistente', () => {
  const gate = path.join(ROOT, 'formal', 'gate.cjs');
  const missing = path.join(os.tmpdir(), 'formal-tools-inesistente-xyz');
  const env = { ...process.env, CARONTE_FORMAL_TOOLS: missing };
  const cli = (...a) => spawnSync(process.execPath, [gate, ...a], { cwd: ROOT, env, encoding: 'utf8' });
  const f99 = cli('--property', 'F99');
  assert.equal(f99.status, 2);
  assert.match(f99.stderr, /proprietà ignota: F99/);
  assert.equal(cli('--sconosciuto').status, 2);
  const none = cli();
  assert.equal(none.status, 1);
  assert.match(none.stderr, /strumento mancante|Java/);
});
