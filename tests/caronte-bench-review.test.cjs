'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const r = require('../tools/caronte-bench/review.cjs');

const root = path.join(__dirname, '..');
const cal = JSON.parse(fs.readFileSync(path.join(root, 'tools', 'caronte-bench', 'calibration.json'), 'utf8'));
const protocol = JSON.parse(fs.readFileSync(path.join(root, '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json'), 'utf8'));
const TH = protocol.review.calibration;

const reply = (n) => JSON.stringify({ scores: Object.fromEntries(r.GRID.map((k) => [k, n])), notes: 'ok' });
const replyTotal = (total) => {
  const scores = Object.fromEntries(r.GRID.map((k) => [k, 0]));
  let left = total;
  for (const k of r.GRID) { scores[k] = Math.min(2, left); left -= scores[k]; }
  return JSON.stringify({ scores, notes: 'x' });
};
const oracle = () => {
  const good = new Set(cal.pairs.map((p) => r.buildBlindPrompt({ goal: p.goal, diff: p[p.better].diff })));
  return (prompt) => (good.has(prompt) ? replyTotal(8) : replyTotal(3));
};

test('GRID e validateReview', () => {
  assert.deepEqual([...r.GRID], ['casi-limite', 'leggibilita', 'no-duplicazione', 'test', 'diff-minimo']);
  assert.ok(Object.isFrozen(r.GRID));
  const ok = r.validateReview(JSON.parse(reply(2)));
  assert.equal(ok.ok, true);
  assert.equal(ok.total, 10);
  const mk = (scores, notes) => r.validateReview({ scores, notes });
  const full = Object.fromEntries(r.GRID.map((k) => [k, 1]));
  assert.equal(mk(full, 'a').total, 5);
  assert.equal(mk({ ...full, test: 3 }, 'a').ok, false);
  assert.equal(mk({ ...full, test: -1 }, 'a').ok, false);
  assert.equal(mk({ ...full, test: 1.5 }, 'a').ok, false);
  assert.equal(mk({ ...full, test: '1' }, 'a').ok, false);
  const { test: _t, ...missing } = full;
  assert.equal(mk(missing, 'a').ok, false);
  assert.equal(mk({ ...full, extra: 1 }, 'a').ok, false);
  assert.equal(r.validateReview({ scores: full }).ok, false);
  assert.equal(mk(full, null).ok, false);
  const bad = mk({ ...full, test: 3 }, 'a');
  assert.equal(bad.total, null);
  assert.ok(bad.errors.length > 0);
});

test('calibrationPassed', () => {
  assert.equal(r.calibrationPassed({ correct: 7, agreement: 0.8 }, TH), true);
  assert.equal(r.calibrationPassed({ correct: 6, agreement: 1 }, TH), false);
  assert.equal(r.calibrationPassed({ correct: 8, agreement: 0.75 }, TH), false);
  assert.equal(r.calibrationPassed({ correct: 7, agreement: 0.79 }, TH), false);
});

test('anonymizeDiff', () => {
  const diff = [
    'diff --git a/lib/x.ts b/lib/x.ts', '--- a/lib/x.ts', '+++ b/lib/x.ts', '@@ -1 +1 @@', '-a', '+// Caronte ICM RTK',
    'diff --git a/.icm/run.json b/.icm/run.json', '+secret',
    'diff --git a/CLAUDE.md b/CLAUDE.md', '+rules',
    'diff --git a/.claude/x.md b/.claude/x.md', '+hook',
    'diff --git a/docs/AGENTS.md b/docs/AGENTS.md', '+agents',
    '',
  ].join('\n');
  const out = r.anonymizeDiff(diff);
  assert.ok(out.includes('lib/x.ts'));
  assert.ok(out.includes('[omesso]'));
  for (const w of ['secret', 'rules', 'hook', 'agents', 'Caronte', 'ICM', 'RTK']) assert.ok(!out.includes(w), w);
  assert.equal(r.anonymizeDiff('nessun blocco'), 'nessun blocco');
});

test('prompt cieco', () => {
  const p = r.buildBlindPrompt({ goal: 'Fare X', diff: 'diff --git a/lib/a.ts b/lib/a.ts\n+ok\n' });
  assert.ok(p.includes('Fare X'));
  assert.ok(p.includes('+ok'));
  for (const k of r.GRID) assert.ok(p.includes(k));
  assert.ok(p.includes('"scores"'));
  assert.ok(p.includes('"notes"'));
  assert.ok(p.includes('0'));
  assert.ok(!/caronte|braccio/i.test(p));
});

test('il revisore non vede criterion, defect, better', () => {
  const seen = [];
  const rev = (prompt, meta) => { seen.push({ prompt, meta }); return reply(1); };
  r.calibrate(cal, rev, TH);
  assert.equal(seen.length, 16 + 16);
  for (const s of seen) {
    assert.deepEqual(Object.keys(s.meta).sort(), ['id', 'kind']);
    for (const p of cal.pairs) {
      assert.ok(!s.prompt.includes(p.defect), 'defect');
      assert.ok(!s.prompt.includes(`"${p.criterion}":`) || r.GRID.includes(p.criterion));
    }
  }
  assert.ok(cal.pairs.every((p) => p.defect.length > 3 && !seen.some((s) => s.prompt.includes(p.defect))));
});

test('parseReview', () => {
  assert.equal(r.parseReview(`Ecco: ${reply(2)} fine`).total, 10);
  assert.equal(r.parseReview('{non json}').ok, false);
  assert.match(r.parseReview('{non json}').errors[0], /JSON non valido/);
  const none = r.parseReview('niente');
  assert.equal(none.ok, false);
  assert.equal(none.total, null);
  assert.equal(r.parseReview('} {').ok, false);
  assert.equal(r.parseReview('{"scores":{}}').ok, false);
});

test('calibrate con revisori finti', () => {
  const good = r.calibrate(cal, oracle(), TH);
  assert.deepEqual(good, { correct: 8, agreement: 1, passed: true, invalid: 0 });
  const inverted = oracle();
  const flip = (prompt, meta) => (JSON.parse(inverted(prompt, meta)).scores['test'] === 2 && false) || inverted(prompt, meta) === replyTotal(8) ? replyTotal(3) : replyTotal(8);
  const bad = r.calibrate(cal, flip, TH);
  assert.equal(bad.correct, 0);
  assert.equal(bad.passed, false);
  let n = 0;
  const alt = () => replyTotal(n++ % 2 === 0 ? 0 : 2);
  const unstable = r.calibrate(cal, alt, TH);
  assert.equal(unstable.agreement, 0);
  assert.equal(unstable.passed, false);
  const tie = r.calibrate(cal, () => reply(1), TH);
  assert.equal(tie.correct, 0);
  assert.equal(tie.agreement, 1);
  assert.equal(tie.invalid, 0);
  const junk = r.calibrate(cal, () => 'boh', TH);
  assert.equal(junk.invalid, 32);
  assert.equal(junk.correct, 0);
  assert.equal(junk.agreement, 0);
  assert.throws(() => r.calibrate(cal, () => Promise.resolve(reply(1)), TH), TypeError);
});

test('maxDelta del retest viene dalle soglie, non dal file', () => {
  let n = 0;
  const diff2 = () => replyTotal(n++ % 2 === 0 ? 0 : 2);
  assert.equal(cal.maxDelta, 1);
  assert.equal(r.calibrate(cal, diff2, { ...TH, maxDelta: 1 }).agreement, 0);
  n = 0;
  assert.equal(r.calibrate(cal, diff2, { ...TH, maxDelta: 2 }).agreement, 1);
  const wide = { ...cal, maxDelta: 5 };
  n = 0;
  assert.equal(r.calibrate(wide, diff2, { ...TH, maxDelta: 1 }).agreement, 0);
  n = 0;
  const diff1 = () => replyTotal(n++ % 2 === 0 ? 0 : 1);
  assert.equal(r.calibrate(cal, diff1, { ...TH, maxDelta: 1 }).agreement, 1);
  n = 0;
  assert.equal(r.calibrate(cal, diff1, { ...TH, maxDelta: 0 }).agreement, 0);
});

test('calibration.json: schema', () => {
  assert.equal(cal.pairs.length, TH.pairs);
  assert.equal(cal.retest.length, TH.retest);
  assert.deepEqual(cal.pairs.map((p) => p.better), ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b']);
  const text = JSON.stringify(cal);
  assert.ok(!/"(results|passed)"/.test(text));
  assert.ok(!/claude-|sonnet|opus|haiku/i.test(text));
  const files = /(pricing|(^|\/)dates?\.|(^|\/)cli\.|queue|config|http-client|logger|scheduler|worker|static|orders|products|users|invoice)/i;
  assert.ok(!files.test(text.replace(/"goal":"[^"]*"/g, '')));
  for (const k of ['pricing', 'invoice', 'currency', 'discount', 'queue', 'scheduler', 'logger']) assert.ok(!text.toLowerCase().includes(k), k);
  assert.equal(cal.pairs[7].goal, 'Correggere capitalize(s): se la stringa inizia con spazi, la maiuscola va applicata al primo carattere diverso da spazio; il resto della stringa non cambia.');
  for (const p of cal.pairs) assert.ok(r.GRID.includes(p.criterion), p.id);
});

function checkHunks(diff, id) {
  const lines = diff.split('\n');
  let hunks = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(lines[i]);
    if (!m) continue;
    hunks += 1;
    const wantOld = m[2] === undefined ? 1 : Number(m[2]);
    const wantNew = m[4] === undefined ? 1 : Number(m[4]);
    let o = 0; let nw = 0; let j = i + 1;
    while (j < lines.length && !/^(@@|diff --git )/.test(lines[j])) {
      const c = lines[j][0];
      if (c === ' ') { o += 1; nw += 1; } else if (c === '-') o += 1; else if (c === '+') nw += 1;
      j += 1;
    }
    assert.equal(o, wantOld, `${id} vecchie`);
    assert.equal(nw, wantNew, `${id} nuove`);
  }
  assert.ok(hunks > 0, `${id} senza hunk`);
}

test('calibration.json: hunk coerenti con le intestazioni @@', () => {
  for (const p of cal.pairs) { checkHunks(p.a.diff.replace(/\n$/, ''), `${p.id}a`); checkHunks(p.b.diff.replace(/\n$/, ''), `${p.id}b`); }
  for (const t of cal.retest) checkHunks(t.diff.replace(/\n$/, ''), t.id);
  assert.throws(() => checkHunks('@@ -1,2 +1,1 @@\n-a\n', 'x'), /vecchie/);
});

test('review.cjs non nomina live-v3', () => {
  assert.ok(!fs.readFileSync(path.join(root, 'tools', 'caronte-bench', 'review.cjs'), 'utf8').includes('live-v3'));
});

test('validateReview: scores assente, null o stringa', () => {
  for (const x of [null, undefined, {}, { scores: null, notes: 'a' }, { scores: 'x', notes: 'a' }, { scores: 5, notes: 'a' }]) {
    assert.deepEqual(r.validateReview(x), { ok: false, total: null, errors: ['scores mancante'] });
  }
});

test('parseReview: messaggi e posizioni delle graffe', () => {
  const none = ['niente', '{x', '}x', '} {'];
  for (const t of none) assert.match(r.parseReview(t).errors[0], /^(nessun JSON|JSON non valido)/);
  for (const t of ['niente', '{x', '}x']) assert.equal(r.parseReview(t).errors[0], 'nessun JSON nella risposta');
  assert.equal(r.parseReview(reply(1)).total, 5);
  assert.equal(r.parseReview(`x${reply(1)}`).total, 5);
});

test('parseReview: graffa chiusa prima di quella aperta', () => {
  for (const t of ['} {', '}{']) {
    const out = r.parseReview(t);
    assert.equal(out.ok, false);
    assert.match(out.errors[0], /^JSON non valido/);
  }
});
