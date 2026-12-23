'use strict';
// Revisione cieca del bench-kit: griglia, validazione, prompt anonimo e calibrazione del revisore.

const GRID = Object.freeze(['casi-limite', 'leggibilita', 'no-duplicazione', 'test', 'diff-minimo']);

const DESCRIPTIONS = Object.freeze({
  'casi-limite': 'gestisce input vuoti, estremi e non validi',
  leggibilita: 'nomi chiari, niente numeri magici, struttura semplice',
  'no-duplicazione': 'nessun codice copiato o logica ripetuta',
  test: 'test presenti, significativi e che verificano il comportamento',
  'diff-minimo': 'cambia solo cio che serve, senza riformattazioni o rinomine estranee',
});

const isScore = (v) => Number.isInteger(v) && v >= 0 && v <= 2;

const scoreErrors = (scores) => [
  ...GRID.filter((k) => !isScore(scores[k])).map((k) => `criterio non valido: ${k}`),
  ...Object.keys(scores).filter((k) => !GRID.includes(k)).map((k) => `criterio sconosciuto: ${k}`),
];

const fail = (errors) => ({ ok: false, total: null, errors });

function validateReview(x) {
  const scores = x && x.scores;
  if (!scores || typeof scores !== 'object') return fail(['scores mancante']);
  const errors = scoreErrors(scores);
  if (typeof x.notes !== 'string') errors.push('notes deve essere una stringa');
  if (errors.length) return fail(errors);
  return { ok: true, total: GRID.reduce((t, k) => t + scores[k], 0), errors };
}

const calibrationPassed = ({ correct, agreement }, t) => correct >= t.minCorrect && agreement >= t.minAgreement;

const DROPPED = /^(\.claude|\.icm|\.metrics|coverage)\/|(^|\/)CLAUDE[^/]*\.md$|(^|\/)AGENTS\.md$/;
const KIT_TERMS = /\b(caronte|icm|rtk|fsr|ecc|LAVORO_LEGGERO|crapper|dryer|mutator|quality-receipt|braccio [ABC])\b/gi;

function blockPath(block) {
  const m = /^a\/(\S+)/.exec(block);
  return m ? m[1] : '';
}

function anonymizeDiff(diff) {
  const [head, ...blocks] = diff.split(/^diff --git /m);
  const kept = blocks.filter((b) => !DROPPED.test(blockPath(b)));
  return [head, ...kept.map((b) => `diff --git ${b}`)].join('').replace(KIT_TERMS, '[omesso]');
}

function buildBlindPrompt({ goal, diff }) {
  const criteria = GRID.map((k) => `- ${k}: ${DESCRIPTIONS[k]}`);
  const shape = `{"scores":{${GRID.map((k) => `"${k}":0`).join(',')}},"notes":"..."}`;
  return [
    'Valuta il diff seguente come revisore di codice.',
    `Obiettivo del lavoro: ${goal}`,
    'Criteri, ciascuno con un punteggio intero da 0 (scadente) a 2 (ottimo):',
    ...criteria,
    'Diff:',
    '```diff',
    anonymizeDiff(diff),
    '```',
    `Rispondi solo con JSON: ${shape}`,
  ].join('\n');
}

function parseReview(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b < 0) return { ok: false, total: null, errors: ['nessun JSON nella risposta'] };
  try {
    return validateReview(JSON.parse(text.slice(a, b + 1)));
  } catch (e) {
    return { ok: false, total: null, errors: [`JSON non valido: ${e.message}`] };
  }
}

function ask(reviewer, goal, diff, meta, tally) {
  const out = reviewer(buildBlindPrompt({ goal, diff }), meta);
  if (out && typeof out.then === 'function') throw new TypeError('il revisore deve essere sincrono');
  const review = parseReview(out);
  if (!review.ok) tally.invalid += 1;
  return review;
}

const badSide = (pair) => (pair.better === 'a' ? 'b' : 'a');

function pairCorrect(cal, reviewer, tally) {
  return cal.pairs.filter((p) => {
    const meta = { id: p.id, kind: 'pair' };
    const good = ask(reviewer, p.goal, p[p.better].diff, meta, tally);
    const bad = ask(reviewer, p.goal, p[badSide(p)].diff, meta, tally);
    return good.ok && bad.ok && good.total > bad.total;
  }).length;
}

function retestAgree(cal, reviewer, tally, maxDelta) {
  return cal.retest.filter((r) => {
    const meta = { id: r.id, kind: 'retest' };
    const t1 = ask(reviewer, r.goal, r.diff, meta, tally);
    const t2 = ask(reviewer, r.goal, r.diff, meta, tally);
    return t1.ok && t2.ok && Math.abs(t1.total - t2.total) <= maxDelta;
  }).length;
}

function calibrate(cal, reviewer, thresholds) {
  const tally = { invalid: 0 };
  const correct = pairCorrect(cal, reviewer, tally);
  const agreement = retestAgree(cal, reviewer, tally, thresholds.maxDelta) / cal.retest.length;
  return { correct, agreement, passed: calibrationPassed({ correct, agreement }, thresholds), invalid: tally.invalid };
}

module.exports = { GRID, validateReview, calibrationPassed, anonymizeDiff, buildBlindPrompt, parseReview, calibrate };
