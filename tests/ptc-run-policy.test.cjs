'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { runPlan } = require(path.join(ROOT, 'tools', 'ptc-local', 'ptc-local.cjs'));

const DOCS = ['CLAUDE.md', 'README.md', 'README.it.md', 'GUIDA.md', '.claude/skills/ptc-locale/SKILL.md',
  'docs/Caronte_PTC_Locale_Contratto.md', 'docs/Caronte_PTC_Default.md', 'tools/ptc-local/ptc-mcp-server.cjs'];
const THRESHOLD = /(>= ?5|almeno 5|oltre 5|da 5) letture|cinque o piu letture|five or more reads/i;

const plan = (steps, output) => JSON.stringify({ version: 1, steps, output: output || steps[steps.length - 1].id });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-policy-'));

test('policy: nessuna soglia numerica di letture nelle fonti della regola', () => {
  for (const f of DOCS) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(text, THRESHOLD, `soglia ancora presente in ${f}`);
  }
});

test('policy: ptc_run e ptc_validate danno lo stesso errore, senza I/O ne log', async () => {
  const dir = tmp();
  const logDir = path.join(dir, 'logs');
  const bad = plan([{ id: 'a', tool: 'readFile', args: { path: 'x.txt' } }, { id: 'b', op: 'count', from: 'zzz' }]);
  const a = await runPlan(bad, { root: dir, validateOnly: true });
  const b = await runPlan(bad, { root: dir, validateOnly: false, logDir });
  assert.equal(a.stdout, b.stdout);
  assert.equal(a.exitCode, b.exitCode);
  assert.notEqual(a.exitCode, 0);
  // Modifica voluta (P0.5): la validazione fallita non scrive runs/calls ma lascia un solo evento di telemetria.
  assert.deepEqual(fs.readdirSync(logDir), ['attempts.jsonl']);
  const events = fs.readFileSync(path.join(logDir, 'attempts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(events.length, 1);
  assert.ok(['E_SCHEMA', 'E_REF'].includes(events[0].status));
  assert.deepEqual(fs.readdirSync(dir), ['logs']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('T21: ptc_validate non legge file del progetto', async () => {
  const missing = path.join(os.tmpdir(), 'ptc-policy-assente-' + process.pid);
  const names = ['readFileSync', 'readdirSync', 'statSync', 'openSync'];
  const orig = {};
  let hits = 0;
  for (const n of names) {
    orig[n] = fs[n];
    fs[n] = function (p, ...rest) { if (String(p).startsWith(missing)) hits++; return orig[n].call(this, p, ...rest); };
  }
  try {
    const ok = plan([{ id: 'a', tool: 'readFile', args: { path: 'a.txt' } }]);
    const r = await runPlan(ok, { root: missing, validateOnly: true });
    assert.equal(r.stdout, '{"valid":true}\n');
    assert.equal(r.exitCode, 0);
  } finally {
    for (const n of names) fs[n] = orig[n];
  }
  assert.equal(hits, 0);
});

test('T03: "${id}" letterale al posto di {"ref":"id"} da E_REF con suggerimento', async () => {
  const dir = tmp();
  const bad = plan([
    { id: 'p', tool: 'glob', args: { pattern: '*.txt' } },
    { id: 'q', tool: 'readFile', args: { path: '${p}' } },
  ]);
  const r = await runPlan(bad, { root: dir, validateOnly: true });
  assert.equal(r.exitCode, 2);
  const err = JSON.parse(r.stdout).error;
  assert.equal(err.code, 'E_REF');
  assert.equal(err.step, 'q');
  assert.ok(err.message.includes('{"ref":"p"}'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('T03: il suggerimento contiene esattamente l\'id riferito, anche per id diversi e alias as', async () => {
  const dir = tmp();
  for (const id of ['hits', 'file_list']) {
    const bad = plan([
      { id, tool: 'glob', args: { pattern: '*.txt' } },
      { id: 'q', tool: 'readFile', args: { path: '${' + id + '}' } },
    ]);
    const err = JSON.parse((await runPlan(bad, { root: dir, validateOnly: true })).stdout).error;
    assert.equal(err.code, 'E_REF');
    assert.ok(err.message.includes('{"ref":"' + id + '"}'), err.message);
    assert.ok(err.message.includes('il passo "' + id + '"'), err.message);
  }
  const alias = plan([
    { id: 'hits', tool: 'glob', args: { pattern: '*.txt' } },
    { id: 'q', tool: 'readFile', each: 'hits', as: 'it', args: { path: '${it}' } },
  ]);
  const err = JSON.parse((await runPlan(alias, { root: dir, validateOnly: true })).stdout).error;
  assert.equal(err.code, 'E_REF');
  assert.ok(err.message.includes('{"ref":"it"}'), err.message);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('T03: un vero riferimento e valori null, numerici o booleani in args non sollevano la diagnostica', async () => {
  const dir = tmp();
  const withRef = plan([
    { id: 'hits', tool: 'glob', args: { pattern: '*.txt' } },
    { id: 'q', tool: 'readFile', args: { path: { ref: 'hits' } } },
  ]);
  assert.equal((await runPlan(withRef, { root: dir, validateOnly: true })).stdout, '{"valid":true}\n');
  for (const v of [null, 3, true]) {
    const p = plan([{ id: 'q', tool: 'readFile', args: { path: 'a.txt', startLine: v } }]);
    const r = await runPlan(p, { root: dir, validateOnly: true });
    assert.doesNotMatch(r.stdout, /E_INTERNAL|letterale/, String(v));
  }
  const nul = plan([{ id: 'q', tool: 'readFile', args: { path: 'a.txt', startLine: null } }]);
  assert.equal((await runPlan(nul, { root: dir, validateOnly: true })).stdout, '{"valid":true}\n');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('T03: id sconosciuto o stringa dentro un testo piu lungo restano letterali', async () => {
  const dir = tmp();
  for (const s of ['${zzz}', 'prefisso ${p} suffisso']) {
    const ok = plan([
      { id: 'p', tool: 'glob', args: { pattern: '*.txt' } },
      { id: 'q', tool: 'readFile', args: { path: s } },
    ]);
    const r = await runPlan(ok, { root: dir, validateOnly: true });
    assert.equal(r.stdout, '{"valid":true}\n');
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
