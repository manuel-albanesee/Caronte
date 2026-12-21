'use strict';
// Indice compatto delle ricette PTC e resolver locale lessicale (P2.1).
// L'indice e' generato dal registro (mai copiato a mano) ed e' separato dagli indici FSR: nessun processo figlio, nessuna rete.
const crypto = require('node:crypto');
const { RECIPES } = require('./recipes.cjs');

const THRESHOLD = 3; // punteggio minimo del primo candidato
const MARGIN = 2; // scarto minimo fra primo e secondo candidato
const DEFAULT_TIMEOUT_MS = 800;
const MIN_TOP1_PRECISION = Object.freeze({ num: 4, den: 5 });
const REASONS = Object.freeze(['match', 'no_match', 'ambiguous', 'negated', 'unit_mismatch', 'not_allowed', 'fsr_missing', 'fsr_timeout', 'fsr_stale_index', 'fsr_obsolete_id', 'write_split']);
const INTENT_WEIGHT = 3;
const KEYWORD_WEIGHT = 2;
const NEGATIVE_WEIGHT = 3;

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---- Indice -------------------------------------------------------------
function buildCards(registry) {
  const cards = [];
  for (const id of Object.keys(registry)) {
    const r = registry[id];
    for (const lang of ['it', 'en']) {
      cards.push({
        id: r.id, revision: r.revision, lang,
        intents: [...r.card[lang].intents], keywords: [...r.card[lang].keywords],
        negatives: [...r.card.negatives], required: [...r.card.required],
      });
    }
  }
  return cards.sort((a, b) => cmpStr(a.id + a.lang, b.id + b.lang));
}

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort(cmpStr).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

function indexVersion(cards) {
  return crypto.createHash('sha256').update(canonical(cards), 'utf8').digest('hex');
}

function promptText(r) {
  return `${r.id} r${r.revision} [${r.access}] ${r.description}\nargs: ${r.args.join(', ')}\nex: ${r.card.en.intents[0]}`;
}

const bytesOf = (r) => Buffer.byteLength(promptText(r), 'utf8');

// ---- Normalizzazione ----------------------------------------------------
function tokenize(text) {
  const plain = String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return plain.replace(/[^a-z0-9_]+/g, ' ').split(' ').filter(Boolean);
}

function hasPhrase(tokens, phrase) {
  if (phrase.length === 0) return false;
  for (let i = 0; i + phrase.length <= tokens.length; i += 1) {
    if (phrase.every((p, k) => tokens[i + k] === p)) return true;
  }
  return false;
}

const countHits = (tokens, phrases) => phrases.filter((p) => hasPhrase(tokens, tokenize(p))).length;

// ---- Punteggio ----------------------------------------------------------
function langScore(tokens, side) {
  return INTENT_WEIGHT * countHits(tokens, side.intents) + KEYWORD_WEIGHT * countHits(tokens, side.keywords);
}

function scoreCard(tokens, r) {
  const c = r.card;
  return langScore(tokens, c.it) + langScore(tokens, c.en) - NEGATIVE_WEIGHT * countHits(tokens, c.negatives);
}

function rankAll(tokens, registry, allowed) {
  const rows = Object.keys(registry).map((id) => ({ id, score: scoreCard(tokens, registry[id]) }));
  const byScore = (a, b) => b.score - a.score || cmpStr(a.id, b.id);
  return { allowed: rows.filter((x) => allowed.has(x.id)).sort(byScore), all: rows.sort(byScore) };
}

// ---- Regole esplicite ---------------------------------------------------
const NEG_PHRASES = [['non'], ['don', 't'], ['do', 'not'], ['never'], ['mai']];
const OPEN_VERBS = new Set(['apri', 'open', 'leggi', 'read']);
const LINE_WORDS = new Set(['riga', 'line']);
const WRITE_WORDS = new Set(['correggile', 'correggi', 'correggere', 'modificale', 'modifica', 'fix', 'edit', 'update', 'aggiorna', 'riscrivi', 'rewrite', 'sostituisci', 'replace']);
const OCC_WORDS = new Set(['occorrenze', 'occorrenza', 'occurrences', 'occurrence']);
const LINE_UNIT_WORDS = new Set(['righe', 'riga', 'lines', 'line']);
const TOOL_WORDS = [
  ['Grep', new Set(['corrispondenza', 'corrispondenze', 'cerca', 'search', 'grep', 'match', 'trova', 'find'])],
  ['Glob', new Set(['elenca', 'list', 'glob'])],
  ['Read', new Set(['apri', 'open', 'leggi', 'read'])],
];

function nativeTool(tokens) {
  const hit = TOOL_WORDS.find(([, words]) => tokens.some((t) => words.has(t)));
  return hit ? hit[0] : undefined;
}

function native(reason, tool) {
  const out = { choice: 'native', reason, source: 'local', bytes: 0 };
  if (tool) out.tool = tool;
  return out;
}

function recipeVerbs(registry, allowed) {
  const verbs = new Set();
  for (const id of allowed) {
    const c = registry[id].card;
    for (const side of [c.it, c.en]) {
      for (const p of [...side.intents, ...side.keywords]) verbs.add(tokenize(p)[0]);
    }
  }
  return verbs;
}

function negatedRest(tokens, verbs) {
  for (const phrase of NEG_PHRASES) {
    for (let i = 0; i + phrase.length < tokens.length; i += 1) {
      if (phrase.every((p, k) => tokens[i + k] === p) && verbs.has(tokens[i + phrase.length])) {
        return tokens.slice(i + phrase.length + 1);
      }
    }
  }
  return null;
}

function isDirectRead(tokens) {
  if (!tokens.some((t) => OPEN_VERBS.has(t))) return false;
  return tokens.some((t, i) => LINE_WORDS.has(t) && /^\d+$/.test(tokens[i + 1] || ''));
}

function unitOf(tokens) {
  if (tokens.some((t) => OCC_WORDS.has(t)) || hasPhrase(tokens, ['stessa', 'riga']) || hasPhrase(tokens, ['same', 'line'])) return 'occurrences';
  return tokens.some((t) => LINE_UNIT_WORDS.has(t)) ? 'lines' : null;
}

function cardMentionsOccurrences(r) {
  const c = r.card;
  const all = [...c.it.intents, ...c.it.keywords, ...c.en.intents, ...c.en.keywords];
  return all.some((p) => tokenize(p).some((t) => OCC_WORDS.has(t)));
}

function recipeResult(r, args, reason, source) {
  return { choice: 'recipe', recipeId: r.id, revision: r.revision, args, reason, source, bytes: bytesOf(r) };
}

function finalize(r, tokens, source) {
  const unit = unitOf(tokens);
  const args = {};
  if (unit && r.args.includes('unit')) args.unit = unit;
  if (unit === 'occurrences' && !r.args.includes('unit') && !cardMentionsOccurrences(r)) return native('unit_mismatch', 'Grep');
  if (tokens.some((t) => WRITE_WORDS.has(t))) return { ...recipeResult(r, args, 'write_split', source), followUp: 'Edit' };
  return recipeResult(r, args, 'match', source);
}

// ---- Decisione locale ---------------------------------------------------
function allowedIds(registry, allowed) {
  const ids = Object.keys(registry);
  if (!allowed) return new Set(ids);
  return new Set(ids.filter((id) => allowed.has(id)));
}

function rankedDecision(tokens, registry, allowed) {
  const { allowed: ranked, all } = rankAll(tokens, registry, allowed);
  const [best, second] = ranked;
  if (best && best.score >= THRESHOLD) {
    if (second && second.score > 0 && best.score - second.score < MARGIN) return { result: native('ambiguous', nativeTool(tokens)) };
    return { result: finalize(registry[best.id], tokens, 'local') };
  }
  if (all[0].score >= THRESHOLD) {
    const blocked = unitOf(tokens) === 'occurrences' && registry[all[0].id].args.includes('unit');
    return { result: native(blocked ? 'unit_mismatch' : 'not_allowed', nativeTool(tokens)) };
  }
  return { result: native('fsr_missing', nativeTool(tokens)), fsrEligible: true };
}

function localDecision(query, opts) {
  const registry = opts.registry || RECIPES;
  const tokens = tokenize(query);
  const allowed = allowedIds(registry, opts.allowed);
  if (allowed.size === 0) return { result: native('not_allowed', nativeTool(tokens)) };
  const rest = negatedRest(tokens, recipeVerbs(registry, allowed));
  if (rest) return { result: native('negated', nativeTool(rest)) };
  if (isDirectRead(tokens)) return { result: native('no_match', 'Read') };
  return rankedDecision(tokens, registry, allowed);
}

function resolveLocal(query, opts = {}) {
  return localDecision(query, opts).result;
}

// ---- Adattatore FSR iniettato -------------------------------------------
const TIMEOUT = Symbol('timeout');
const defaultTimer = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) };

function withTimeout(call, ms, timer) {
  return new Promise((resolve) => {
    const handle = timer.set(() => resolve(TIMEOUT), ms);
    Promise.resolve().then(call).then(
      (v) => { timer.clear(handle); resolve(v); },
      () => { timer.clear(handle); resolve(null); },
    );
  });
}

function fsrFailure(resp, registry, version) {
  if (!resp || typeof resp !== 'object') return 'no_match';
  if (resp.indexVersion !== version) return 'fsr_stale_index';
  const r = registry[resp.id];
  if (!r || r.revision !== resp.revision) return 'fsr_obsolete_id';
  return null;
}

function fsrOutcome(resp, tokens, ctx) {
  if (resp === TIMEOUT) return native('fsr_timeout', nativeTool(tokens));
  const failure = fsrFailure(resp, ctx.registry, ctx.version);
  if (failure) return native(failure, nativeTool(tokens));
  if (!ctx.allowed.has(resp.id)) return native('not_allowed', nativeTool(tokens));
  return finalize(ctx.registry[resp.id], tokens, 'fsr');
}

async function resolve(query, opts = {}) {
  const local = localDecision(query, opts);
  if (!local.fsrEligible || typeof opts.fsr !== 'function') return local.result;
  const registry = opts.registry || RECIPES;
  const ctx = { registry, version: indexVersion(buildCards(registry)), allowed: allowedIds(registry, opts.allowed) };
  const ms = opts.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : opts.timeoutMs;
  const resp = await withTimeout(() => opts.fsr(query), ms, opts.timer || defaultTimer);
  return fsrOutcome(resp, tokenize(query), ctx);
}

// ---- Metriche offline ---------------------------------------------------
function evaluate(items, opts = {}) {
  let eligible = 0; let predicted = 0; let correct = 0; let falsePositives = 0; let bytesInjected = 0; let bytesMax = 0;
  for (const item of items) {
    const r = resolveLocal(item.query, opts);
    const wantRecipe = item.expected.choice === 'recipe';
    const gotRecipe = r.choice === 'recipe';
    if (wantRecipe) eligible += 1;
    if (gotRecipe) predicted += 1;
    if (wantRecipe && gotRecipe && r.recipeId === item.expected.recipeId) correct += 1;
    if (!wantRecipe && gotRecipe) falsePositives += 1;
    bytesInjected += r.bytes;
    bytesMax = Math.max(bytesMax, r.bytes);
  }
  return {
    n: items.length, eligible,
    top1Precision: { num: correct, den: predicted },
    recall: { num: correct, den: eligible },
    falsePositives, bytesInjected, bytesMax,
  };
}

module.exports = {
  THRESHOLD, MARGIN, DEFAULT_TIMEOUT_MS, MIN_TOP1_PRECISION, REASONS,
  cmpStr, hasPhrase, buildCards, indexVersion, promptText, tokenize, resolveLocal, resolve, evaluate,
};
