'use strict';
// Riga di comando di installazione e aggiornamento nel processo: opzioni, esiti e messaggi. Le dipendenze vere sono sostituite.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCli, cli } = require('../install.cjs');
const update = require('../update-cli.cjs');

// Raccoglie ciò che un comando scrive e l'uscita che lascerebbe al processo.
async function captured(action) {
  const lines = { out: [], err: [] }, { log, error } = console, exit = process.exitCode, write = process.stderr.write;
  console.log = text => lines.out.push(text);
  console.error = text => lines.err.push(text);
  process.stderr.write = text => { lines.err.push(String(text)); return true; };
  process.exitCode = undefined;
  try { await action(); return { ...lines, exit: process.exitCode ?? 0 }; } finally { Object.assign(console, { log, error }); process.stderr.write = write; process.exitCode = exit; }
}
const ready = () => ({ changed: [], headroom: { runtime: 'present' }, fsr: { status: 'present' }, gateGuard: { hook: 'reused' }, rtkHooks: { removed: [], manual: [] }, ecc: {} });
// Strumenti finti: registrano le chiamate e restituiscono l'esito scelto.
function fakes({ result = ready(), formal = { status: 'present' }, retire = () => ({ status: 'nessun hook' }) } = {}) {
  const calls = [], retired = [], order = [];
  return { calls, retired, order, tools: {
    configureAutoUpdate: on => ({ autoUpdate: on }),
    installFromCheckout: (...args) => { order.push('install'); calls.push(args); return result; },
    retireUserRtkHooks: options => { order.push('retire'); retired.push(options); return retire(options); },
    setupFormal: options => { order.push('formal'); calls.push(options); return formal; },
  } };
}

test('opzioni di installazione: valori predefiniti, percorsi con nome e sola lettura', () => {
  const base = { target: '/p', verify: false, readOnly: false, fullEcc: false, gateGuard: undefined, python: false, dependencyPaths: { ecc: undefined, headroom: undefined } };
  assert.deepEqual(parseCli(['/p']), base);
  assert.deepEqual(parseCli(['/p', '--dry-run', '--ecc-full']), { ...base, readOnly: true, fullEcc: true });
  assert.deepEqual(parseCli(['--verify', '/p', '--headroom-python']), { ...base, verify: true, readOnly: true, python: true });
  assert.deepEqual(parseCli(['/p', '--ecc-path=/e', '--headroom-path=/h', '--gate-rtk=/g=1']),
    { ...base, gateGuard: '/g=1', dependencyPaths: { ecc: '/e', headroom: '/h' } });
  assert.equal(parseCli(['/p', '--headroom-python=/py']).python, '/py');
});
test('opzioni di installazione non valide: uso stampato, scelta di Headroom ambigua spiegata', () => {
  for (const args of [[], ['/a', '/b'], ['/p', '--forza'], ['/p', '--verify', '--verify'], ['/p', '--dry-run', '--verify'], ['/p', '--ecc-path= '],
    ['/p', '--ecc-path=/a', '--ecc-path=/b'], ['/p', '--headroom-python', '--headroom-python=/py'], ['/p', '--dry-run=1']]) {
    assert.throws(() => parseCli(args), /^Error: Caronte — node install\.cjs <project-root>/, args.join(' '));
  }
  for (const args of [['/p', '--rtk-path'], ['/p', '--rtk-path=/r']]) {
    assert.throws(() => parseCli(args), { message: 'L’opzione --rtk-path non è più supportata: Caronte non gestisce più RTK, l’output lo comprime Headroom.' }, args.join(' '));
  }
  for (const python of ['--headroom-python', '--headroom-python=/py']) assert.throws(() => parseCli(['/p', '--headroom-path=/h', python]), { message: 'Scegli --headroom-path oppure --headroom-python.' });
});
test('aiuto e aggiornamento automatico non installano nulla', async () => {
  const { calls, tools } = fakes();
  for (const flag of ['--help', '-h']) assert.match((await captured(() => cli(['/p', flag], tools))).out[0], /--enable-auto-update \| --disable-auto-update$/);
  for (const [flag, on] of [['--enable-auto-update', true], ['--disable-auto-update', false]]) {
    assert.deepEqual(JSON.parse((await captured(() => cli([flag], tools))).out[0]), { autoUpdate: on });
  }
  await assert.rejects(cli(['/p', '--enable-auto-update'], tools), /node install\.cjs/);
  assert.deepEqual(calls, []);
});
test('una versione di Node.js precedente alla 22 è rifiutata', async t => {
  const versions = Object.getOwnPropertyDescriptor(process, 'versions'), { calls, tools } = fakes();
  t.after(() => Object.defineProperty(process, 'versions', versions));
  Object.defineProperty(process, 'versions', { ...versions, value: { ...process.versions, node: '21.30.0' } });
  await assert.rejects(cli(['/p', '--dry-run'], tools), { message: 'Caronte requires Node.js 22 or later.' });
  assert.deepEqual(calls, []);
});
test('--verify: verificato solo se ogni parte è presente e niente cambierebbe', async () => {
  const run = options => { const f = fakes(options); return captured(() => cli(['/p', '--verify', '--ecc-full'], f.tools)).then(r => ({ ...r, calls: f.calls })); };
  const good = await run();
  assert.deepEqual([good.exit, JSON.parse(good.out[0]).verified, good.err], [0, true, []]);
  const [target, readOnly, , fullEcc, options] = good.calls[0];
  assert.deepEqual([target, readOnly, fullEcc, options.manageEcc, options.progress, options.headroomPython], ['/p', true, true, true, undefined, undefined]);
  assert.deepEqual(good.calls[1], { dry: true, progress: undefined });
  const missing = [{ changed: ['x'] }, { headroom: { runtime: 'planned' } }, { fsr: undefined }, { fsr: { status: 'planned' } }, { gateGuard: { hook: 'added' } }, { gateGuard: undefined },
    { rtkHooks: { removed: ['x'], manual: [] } }, { rtkHooks: { removed: [], manual: ['x'] } }];
  const bad = [{ status: 'da rimuovere' }, { status: 'illeggibile' }, { status: 'mantenuto' }, { status: 'nessun hook', manual: true }];
  for (const user of bad) {
    const r = await run({ result: { ...ready(), rtkHooks: { removed: [], manual: [] } }, retire: () => user });
    assert.deepEqual([r.exit, JSON.parse(r.out[0]).verified], [1, false], JSON.stringify(user));
  }
  const removed = await run({ retire: () => ({ status: 'rimosso' }) });
  assert.deepEqual([removed.exit, JSON.parse(removed.out[0]).verified], [0, true]);
  for (const over of missing) {
    const r = await run({ result: { ...ready(), ...over } });
    assert.deepEqual([r.exit, JSON.parse(r.out[0]).verified], [1, false], JSON.stringify(over));
  }
  assert.equal((await run({ formal: { status: 'planned' } })).exit, 1);
});
test('--dry-run mostra il riepilogo ed esce con 0 anche con parti mancanti', async () => {
  const r = await captured(() => cli(['/p', '--dry-run'], fakes({ result: { ...ready(), changed: ['x'] }, formal: { status: 'planned' } }).tools));
  const report = JSON.parse(r.out[0]);
  assert.deepEqual([r.exit, report.verified, report.formal.status], [0, undefined, 'planned']);
});
test('installazione: conclusa, già aggiornata o incompleta con uscita 1', async () => {
  const run = options => { const f = fakes(options); return captured(() => cli(['/p'], f.tools)).then(r => ({ ...r, text: r.err.join(''), calls: f.calls })); };
  const same = await run();
  assert.equal(same.exit, 0);
  assert.match(same.text, /Preparo l’installazione in \/p\./);
  assert.match(same.text, /Installazione già aggiornata\./);
  assert.equal(same.calls[0][1], false);
  assert.equal(typeof same.calls[1].progress, 'function');
  assert.match((await run({ result: { ...ready(), changed: ['x'] } })).text, /Installazione completata\./);
  for (const part of ['ecc', 'gateGuard', 'headroom', 'fsr']) {
    const r = await run({ result: { ...ready(), [part]: { error: 'rotto' } } });
    assert.equal(r.exit, 1, part);
    assert.match(r.text, /Installazione incompleta\. Il riepilogo indica le dipendenze da verificare\./);
  }
  assert.equal((await run({ formal: { error: 'rete assente' } })).exit, 1);
  assert.equal((await run({ result: { ...ready(), fsr: undefined } })).exit, 0);
});
test('ritiro dell’hook RTK utente: dopo l’installazione e prima del formale, con gli argomenti attesi', async () => {
  const { atomicWrite } = require('../install.cjs');
  for (const [flag, dry] of [['--verify', true], ['--dry-run', true], [undefined, false]]) {
    const result = ready(), f = fakes({ result });
    await captured(() => cli(flag ? ['/p', flag] : ['/p'], f.tools));
    assert.deepEqual(f.order, ['install', 'retire', 'formal'], String(flag));
    assert.equal(f.retired.length, 1);
    assert.equal(f.retired[0].dry, dry, String(flag));
    assert.equal(f.retired[0].headroom, result.headroom);
    assert.equal(f.retired[0].write, atomicWrite);
    assert.deepEqual(result.rtkHooks.user, { status: 'nessun hook' });
  }
});
test('errore del ritiro: stato errore, uscita 1 e installazione incompleta', async () => {
  const f = fakes({ retire: () => { throw Error('disco pieno'); } });
  const r = await captured(() => cli(['/p'], f.tools));
  assert.equal(r.exit, 1);
  assert.match(r.err.join(''), /Installazione incompleta\./);
  assert.deepEqual(JSON.parse(r.out[0]).rtkHooks.user, { status: 'errore', error: 'disco pieno' });
});
test('messaggi sull’hook RTK utente: rimosso con copia e nota, solo nell’installazione vera', async () => {
  const user = { status: 'rimosso', file: '/u/settings.json', backup: '/u/settings.json.bak', note: 'da controllare' };
  const real = await captured(() => cli(['/p'], fakes({ retire: () => user }).tools));
  const text = real.err.join('');
  assert.ok(text.includes('RTK: hook autonomo tolto da /u/settings.json (copia: /u/settings.json.bak).'));
  assert.ok(text.includes('RTK: da controllare'));
  const dry = await captured(() => cli(['/p', '--dry-run'], fakes({ retire: () => user }).tools));
  assert.equal(dry.err.join('').includes('RTK:'), false);
});

// ---------------------------------------------------------------- caronte update
test('stato di una dipendenza: aggiornata, fallita, assente, in attesa, già all\'ultima', () => {
  assert.equal(update.describe('headroom', { changed: true, version: '2' }), 'Headroom aggiornato a 2.');
  assert.equal(update.describe('headroomCli', { version: '0.28.0', pending: '0.46.0', hint: 'esegui uv tool upgrade headroom-ai' }), 'Headroom 0.28.0: disponibile la 0.46.0, esegui uv tool upgrade headroom-ai.');
  assert.equal(update.describe('ecc', { error: 'rete', version: '1' }), 'ECC: aggiornamento non riuscito (rete). Resta in uso la 1.');
  assert.equal(update.describe('ecc', { error: 'rete' }), 'ECC: aggiornamento non riuscito (rete). Resta in uso la copia precedente.');
  assert.equal(update.describe('altro', {}), 'altro: non gestito dal kit qui (assente o installato esternamente).');
  assert.equal(update.describe('fsr', { version: '1', pending: '2' }), 'FastSkillRetrieval 1: 2 disponibile ma non installato dal gestore pacchetti.');
  assert.equal(update.describe('headroom', { version: '1' }), 'Headroom 1: già all’ultima versione compatibile.');
});
test('caronte update: kit, dipendenze, TLA+ e Z3 in ordine; un errore qualsiasi dà uscita 1 senza fermare il resto', async t => {
  const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-update-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const asked = [];
  const retired = [];
  const run = over => captured(() => update.main([], { cwd, tools: {
    hasInstallation: () => true, installedRevision: () => 'abcdef0123456789', updateMessage: kit => 'Kit ' + kit.revision, updateProject: () => null,
    repairManagedEccRuntime: () => false, selectHeadroom: () => '/bin/headroom',
    sync: async (root, options) => { asked.push([root, options]); return { fsr: { version: '1' } }; },
    retireUserRtkHooks: options => { retired.push(options); return { file: '/u/settings.json', status: 'nessun hook' }; },
    setupFormal: () => ({ status: 'present' }), ...over } }));
  const plain = await run();
  assert.deepEqual([plain.exit, plain.err], [0, []]);
  assert.deepEqual(plain.out, ['Caronte | Kit già alla revisione abcdef012345 del clone locale.', 'Caronte | FastSkillRetrieval 1: già all’ultima versione compatibile.', 'Caronte | TLA+ e Z3: già presenti e verificati.']);
  assert.deepEqual(asked, [[fs.realpathSync(cwd), { apply: ['ecc', 'fsr', 'headroom', 'headroomCli'], headroomExecutable: '/bin/headroom' }]]);
  assert.equal(retired.length, 1);
  assert.deepEqual(Object.keys(retired[0]), ['dry', 'headroom', 'write']);
  assert.deepEqual([retired[0].dry, retired[0].headroom, typeof retired[0].write], [false, { runtime: 'present' }, 'function']);
  assert.match((await run({ installedRevision: () => null })).out[0], /revisione sconosciuta del/);
  const changed = await run({ updateProject: () => ({ revision: '9' }), repairManagedEccRuntime: () => true, setupFormal: () => ({ status: 'installed' }) });
  assert.deepEqual(changed.out.filter((_, i) => i !== 2), ['Caronte | Kit 9', 'Caronte | Ripristinate le dipendenze Node di ECC.', 'Caronte | TLA+ e Z3: installati.']);
  const ecc = await run({ repairManagedEccRuntime: () => { throw Error('npm assente'); } });
  assert.deepEqual([ecc.exit, ecc.err, ecc.out.length], [1, ['Caronte | npm assente'], 3]);
  assert.equal((await run({ sync: async () => ({ ecc: { error: 'rete' }, fsr: {} }) })).exit, 1);
  const formal = await run({ setupFormal: () => ({ error: 'TLA+ e Z3: rete assente' }) });
  assert.deepEqual([formal.exit, formal.out.at(-1)], [1, 'Caronte | TLA+ e Z3: rete assente']);
});
test('caronte update: righe Headroom, assenza e hint', async t => {
  const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-update-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const run = (results, over = {}) => captured(() => update.main([], { cwd, tools: {
    hasInstallation: () => true, installedRevision: () => 'abc', updateProject: () => null, repairManagedEccRuntime: () => false,
    selectHeadroom: () => '/bin/headroom', sync: async () => results, retireUserRtkHooks: () => ({ file: '/f', status: 'nessun hook' }),
    setupFormal: () => ({ status: 'present' }), ...over } }));
  const lines = r => r.out.filter(l => l.includes('Headroom'));
  const hint = await run({ headroomCli: { version: '0.28.0', pending: '0.46.0', hint: 'esegui uv tool upgrade headroom-ai' }, headroom: { version: null } });
  assert.deepEqual(lines(hint), ['Caronte | Headroom 0.28.0: disponibile la 0.46.0, esegui uv tool upgrade headroom-ai.']);
  const external = await run({ headroom: { version: null }, headroomCli: { version: '0.46.0' } });
  assert.deepEqual(lines(external), ['Caronte | Headroom 0.46.0: già all’ultima versione compatibile.']);
  const project = await run({ headroom: { version: '0.45.0' }, headroomCli: { version: null } });
  assert.deepEqual(lines(project), ['Caronte | Headroom 0.45.0: già all’ultima versione compatibile.']);
  const absent = await run({ headroom: { version: null }, headroomCli: { version: null } }, { selectHeadroom: () => null });
  assert.deepEqual(lines(absent), ['Caronte | Headroom assente: esegui caronte install-project per installarlo.']);
  const unreadable = await run({ headroom: { version: null }, headroomCli: { version: null } });
  assert.deepEqual(lines(unreadable), ['Caronte | Headroom: non gestito dal kit qui (assente o installato esternamente).']);
  const keyless = await run({ headroomCli: { version: null } });
  assert.deepEqual(lines(keyless), ['Caronte | Headroom: non gestito dal kit qui (assente o installato esternamente).']);
});
test('caronte update: ritiro dell’hook RTK autonomo', async t => {
  const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-update-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const run = retire => captured(() => update.main([], { cwd, tools: {
    hasInstallation: () => true, installedRevision: () => 'abc', updateProject: () => null, repairManagedEccRuntime: () => false,
    selectHeadroom: () => null, sync: async () => ({}), retireUserRtkHooks: retire, setupFormal: () => ({ status: 'present' }) } }));
  const seen = [];
  const removed = await run(options => { seen.push(options.headroom); return { file: '/u/s.json', status: 'rimosso', backup: '/u/s.bak' }; });
  assert.deepEqual(seen, [{ runtime: 'missing' }]);
  assert.ok(removed.out.includes('Caronte | Hook RTK autonomo tolto da /u/s.json (copia: /u/s.bak).'));
  const note = await run(() => ({ file: '/u/s.json', status: 'mantenuto', note: 'resta' }));
  assert.ok(note.out.includes('Caronte | /u/s.json: resta'));
  assert.equal(note.out.some(l => l.includes('tolto')), false);
  const failed = await run(() => { throw Error('disco pieno'); });
  assert.deepEqual([failed.exit, failed.err], [1, ['Caronte | Hook RTK autonomo non tolto: disco pieno']]);
  assert.equal(failed.out.at(-1), 'Caronte | TLA+ e Z3: già presenti e verificati.');
});
test('caronte update rifiuta opzioni e progetti senza installazione', async () => {
  await assert.rejects(update.main(['--forza']), { message: 'caronte update non accetta opzioni.' });
  await assert.rejects(update.main([], { cwd: os.tmpdir(), tools: { hasInstallation: () => false } }), /^Error: Caronte non è installato in .*Esegui prima caronte install-project/);
});
