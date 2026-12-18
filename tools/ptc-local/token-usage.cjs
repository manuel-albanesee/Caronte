#!/usr/bin/env node
'use strict';
// Token fatturati attribuibili ai risultati dei tool, da un transcript locale di Claude Code.
// Sola lettura, solo libreria standard, nessun processo figlio, nessuna rete.
// Pesi fissi (prezzo relativo all'input): input 1, cacheCreation 1.25, cacheRead 0.1; output separato.
// inputEquivalent = round(input + 1.25 * cacheCreation + 0.1 * cacheRead).
const fs = require('node:fs');
const { canonical } = require('./ptc-local.cjs');

const W_CREATE = 1.25, W_READ = 0.1;
const num = (v) => (typeof v === 'number' ? v : 0);
const fail = (msg) => { throw new Error(msg); };

function parseTranscript(text) {
  const out = [];
  text.split('\n').forEach((raw, i) => {
    if (raw.trim() === '') return;
    try { out.push({ line: i + 1, data: JSON.parse(raw) }); } catch { fail(`riga ${i + 1}: JSON malformato`); }
  });
  return out;
}

function makeRequest(line, data) {
  const u = data.message.usage;
  if (!u || typeof u !== 'object') fail(`riga ${line}: messaggio assistant senza usage`);
  const input = num(u.input_tokens), cacheCreation = num(u.cache_creation_input_tokens), cacheRead = num(u.cache_read_input_tokens);
  return { id: data.message.id, timestamp: data.timestamp, input, cacheCreation, cacheRead, output: num(u.output_tokens), in: input + cacheCreation + cacheRead, out: num(u.output_tokens), toolUses: [] };
}

const isRequest = (d) => d && d.type === 'assistant' && !d.isSidechain && d.message && d.message.id;

function requests(entries) {
  const byId = new Map();
  for (const { line, data } of entries) {
    if (!isRequest(data)) continue;
    const req = makeRequest(line, data);
    const prev = byId.get(req.id);
    req.toolUses = (prev ? prev.toolUses : []).concat(toolBlocks(data.message.content));
    byId.set(req.id, req);
  }
  return [...byId.values()];
}

function toolBlocks(content) {
  if (!Array.isArray(content)) return [];
  return content.filter((b) => b && b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name }));
}

function billed(reqs) {
  const s = { input: 0, cacheCreation: 0, cacheRead: 0, output: 0 };
  for (const r of reqs) for (const k of Object.keys(s)) s[k] += r[k];
  s.inputEquivalent = Math.round(s.input + W_CREATE * s.cacheCreation + W_READ * s.cacheRead);
  return s;
}

function toolCosts(reqs) {
  const groups = [];
  reqs.forEach((r, k) => {
    if (r.toolUses.length === 0) return;
    const next = reqs[k + 1];
    const cost = next ? next.in - r.in - r.out : null;
    const g = { toolUseIds: r.toolUses.map((t) => t.id), tools: r.toolUses.map((t) => t.name), requestId: r.id, timestamp: r.timestamp, cost };
    if (cost !== null && cost < 0) g.anomaly = true;
    groups.push(g);
  });
  return groups;
}

function inWindow(ts, opts) {
  if (!opts.since && !opts.until) return true;
  const t = Date.parse(ts);
  if (Number.isNaN(t)) return false;
  return !(opts.since && t < Date.parse(opts.since)) && !(opts.until && t > Date.parse(opts.until));
}

function summarize(text, opts = {}) {
  const reqs = requests(parseTranscript(text));
  const groups = toolCosts(reqs).filter((g) => inWindow(g.timestamp, opts) && (!opts.toolUse || g.toolUseIds.includes(opts.toolUse)));
  return { billed: billed(reqs.filter((r) => inWindow(r.timestamp, opts))), groups };
}

const FLAGS = { '--since': 'since', '--until': 'until', '--tool-use': 'toolUse' };

function parseArgs(argv) {
  const opts = {};
  let file = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (FLAGS[a]) {
      if (i + 1 >= argv.length) fail(`${a} richiede un valore`);
      opts[FLAGS[a]] = argv[++i];
    } else if (a.startsWith('--') || file !== null) fail(`argomento non valido: ${a}`);
    else file = a;
  }
  if (file === null) fail('uso: token-usage <transcript.jsonl> [--since ISO] [--until ISO] [--tool-use <id>]');
  return { file, opts };
}

function main(argv) {
  try {
    const { file, opts } = parseArgs(argv);
    process.stdout.write(canonical(summarize(fs.readFileSync(file, 'utf8'), opts)) + '\n');
  } catch (e) {
    process.stderr.write(`token-usage: ${e.message}\n`);
    process.exitCode = 2;
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseTranscript, requests, billed, toolCosts, summarize, parseArgs };
