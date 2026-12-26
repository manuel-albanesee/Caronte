'use strict';
// Metriche di qualita del bench-kit: perimetro, kill rate, dimensione del diff, delta CRAP e dryer.

const toSlash = (p) => p.replace(/\\/g, '/');
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

function outOfScope(changed, allowed) {
  const ok = new Set(allowed.map(toSlash));
  return [...new Set(changed.map(toSlash))].filter((f) => !ok.has(f));
}

function killRate(results) {
  if (!results.length) return null;
  return results.filter((r) => r.red === true).length / results.length;
}

const splitLines = (text) => {
  const t = text ? text.replace(/\n$/, '') : '';
  return t === '' ? [] : t.split('\n');
};

function lcsTable(a, b) {
  const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    }
  }
  return t;
}

function diffLines(a, b) {
  const x = splitLines(a);
  const y = splitLines(b);
  return x.length + y.length - 2 * lcsTable(x, y)[0][0];
}

function diffSize(before, after) {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  let total = 0;
  for (const p of paths) total += diffLines(before[p], after[p]);
  return total;
}

const diffRatio = (session, reference) => (reference > 0 ? session / reference : null);

const namespaceOf = (rel) => toSlash(rel).replace(/^src\//, '').replace(/\.[^./]+$/, '').replace(/\//g, '.');

function maxCrap(entries, files) {
  if (!entries) return null;
  const paths = new Set(files.map(toSlash));
  const spaces = new Set(files.map(namespaceOf));
  const values = entries
    .filter((e) => isNum(e.crap) && ((typeof e.file === 'string' && paths.has(toSlash(e.file))) || spaces.has(e.namespace)))
    .map((e) => e.crap);
  return values.length ? Math.max(...values) : null;
}

const delta = (before, after) => (before === null || after === null ? null : after - before);

const deltaCrap = (beforeEntries, afterEntries, files) => delta(maxCrap(beforeEntries, files), maxCrap(afterEntries, files));

const parseDryer = (text) => [...String(text).matchAll(/score[\s=]+(\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1]));

function dryerScore(text) {
  if (text === null || text === undefined) return null;
  const scores = parseDryer(text);
  return scores.length ? Math.max(...scores) : 0;
}

const deltaDryer = (before, after) => delta(before, after);

module.exports = { outOfScope, killRate, diffLines, diffSize, diffRatio, namespaceOf, maxCrap, deltaCrap, parseDryer, dryerScore, deltaDryer };
