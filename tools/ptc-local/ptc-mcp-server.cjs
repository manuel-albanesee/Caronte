#!/usr/bin/env node
'use strict';
// Server MCP stdio in sola lettura sopra il runner PTC locale.
// Un messaggio JSON-RPC 2.0 per riga. root = process.cwd(), nessuna root dal client.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { runPlan, canonical } = require(path.join(__dirname, 'ptc-local.cjs'));
const { authorizedFingerprint, bindingComplete } = require(path.join(__dirname, 'authorize.cjs'));
const { RECIPES } = require(path.join(__dirname, 'recipes.cjs'));
const { CONSTRAINTS, describeConstraint } = require(path.join(__dirname, 'compile-recipe.cjs'));
const { createStore } = require(path.join(__dirname, 'handles.cjs'));
const { createCache, cacheSwitch } = require(path.join(__dirname, 'cache.cjs'));

const SLICE_MAX = 1000;
const REVISION = 'ptc-v3';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const realOf = (p) => { try { return fs.realpathSync(p); } catch { return p; } };

// Sessione degli handle: un solo processo, una sola sessione; nessuna sessione se disattivata.
const makeStore = (o) => (o.enabled ? createStore({ now: o.now, randomId: o.idFactory }) : null);
const makeCache = (o) => (o.cache ? createCache({ now: o.now || Date.now }) : null);
function makeBinding(o, real) {
  const randomId = o.randomId || (() => crypto.randomUUID());
  return { project: real, worktree: real, session: randomId(), perms: sha(real), revision: REVISION };
}
const clearAll = (store, cache) => () => { if (store) store.clear(); if (cache) cache.clear(); };

function createSession(options = {}) {
  if (!options.enabled && !options.cache) return null;
  const root = options.root || process.cwd();
  const binding = makeBinding(options, realOf(root));
  // Binding incompleto: niente store e niente cache.
  const ok = bindingComplete(binding);
  const store = ok ? makeStore(options) : null;
  const cache = ok ? makeCache(options) : null;
  return {
    store,
    cache,
    binding,
    root,
    fingerprint: (paths) => authorizedFingerprint(root, paths),
    handles: store ? { put: (text, inputs) => store.put(binding, text, inputs) } : undefined,
    clear: clearAll(store, cache),
  };
}

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_LINE = 1024 * 1024;
const SERVER_INFO = { name: 'ptc-local', version: '1.0.0' };

// Descrizione di ptc_run generata dal registro: ogni ricetta come id(arg,...).
const describeArg = (recipe, arg) => {
  const c = (CONSTRAINTS[recipe] || {})[arg];
  return c ? `${arg}=${describeConstraint(c)}` : arg;
};
const describeRecipe = (r) => `${r.id}(${r.args.map((a) => describeArg(r.id, a)).join(',')})${r.use ? ': ' + r.use : ''}`;
const runDescription = (recipes) => 'Aggrega file locali in sola lettura, una chiamata, solo il risultato. Solo per: stato run ICM (icm_summary), byte e righe di piu file (file_stats), piu regex su piu file (multi_grep); altre ricette e piani liberi sono rifiutati (E_SCOPE). Per un lookup singolo usa Read o Grep. '
  + 'plan e una stringa JSON: {"recipe":"multi_grep","patterns":["TODO","FIXME"],"glob":"src/**/*.ts"}. '
  + 'Ricette:\n' + Object.values(recipes).map(describeRecipe).join('\n')
  + '\nDiagnosi: ptc_validate.';
// Ricette con vantaggio misurato: le sole ammesse via MCP; il CLI resta libero.
const MCP_RECIPES = Object.freeze(['icm_summary', 'file_stats', 'multi_grep']);
const RUN_DESC = runDescription(Object.fromEntries(MCP_RECIPES.map((id) => [id, RECIPES[id]])));
const VALIDATE_DESC = 'Valida senza eseguire una ricetta ammessa da ptc_run (icm_summary, file_stats, multi_grep): {"valid":true} oppure un errore. Solo per debug.';
const SCOPE_MSG = `operazione non ammessa via MCP: solo le ricette ${MCP_RECIPES.join(', ')} (vantaggio misurato); per il resto usa Read, Grep o Glob`;

const planProp = { type: 'string', description: 'Ricetta o piano come testo JSON' };
const TOOLS = [
  {
    name: 'ptc_run',
    description: RUN_DESC,
    inputSchema: {
      type: 'object',
      properties: { plan: planProp, expect: { type: 'string', description: 'Hash atteso dell\'output (facoltativo)' } },
      required: ['plan'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { 'anthropic/alwaysLoad': true },
  },
  {
    name: 'ptc_validate',
    description: VALIDATE_DESC,
    inputSchema: { type: 'object', properties: { plan: planProp }, required: ['plan'], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
];

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const toolText = (text, isError) => ({ content: [{ type: 'text', text }], isError });
const schemaError = (message) => toolText(JSON.stringify({ error: { code: 'E_SCHEMA', message, step: null } }) + '\n', true);

function initialize(params) {
  const asked = params && params.protocolVersion;
  return {
    protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
    capabilities: { tools: {} },
    serverInfo: SERVER_INFO,
  };
}

const isKnownTool = (name) => TOOLS.some((t) => t.name === name);
const argsOf = (params) => (params.arguments && typeof params.arguments === 'object' ? params.arguments : {});
const expectOf = (name, args) => (name !== 'ptc_validate' && typeof args.expect === 'string' && args.expect ? args.expect : undefined);

const errText = (code, message) => toolText(canonical({ error: { code, message, step: null } }) + '\n', true);
const NOT_FOUND = 'handle inesistente o non piu valido';

// Operazione su handle: plan = {"handle":id,"op":"get"|"slice"|"release",offset?,limit?}. Null se il piano non e un'operazione.
const isPlainObject = (p) => p !== null && typeof p === 'object' && !Array.isArray(p);
const handleOpOf = (p) => (isPlainObject(p) && Object.hasOwn(p, 'handle') ? p : null);
// Piano come valore JSON; undefined se il testo non e JSON (lo giudica runPlan).
function parsePlan(text) {
  try { return JSON.parse(text); } catch { return undefined; }
}
const inScope = (p) => isPlainObject(p) && MCP_RECIPES.includes(p.recipe);

const isInt = (v) => Number.isInteger(v);
const validOffset = (v) => isInt(v) && v >= 0;
const validLimit = (v) => isInt(v) && v >= 1 && v <= SLICE_MAX;
const orDefault = (v, d) => (v === undefined ? d : v);
function parseData(text) {
  try { const res = JSON.parse(text); return res && Array.isArray(res.data) ? res.data : null; } catch { return null; }
}
function sliceOf(text, op) {
  const offset = orDefault(op.offset, 0);
  const limit = orDefault(op.limit, SLICE_MAX);
  if (!validOffset(offset) || !validLimit(limit)) return errText('E_SCHEMA', 'offset intero >= 0 e limit intero 1-1000');
  const all = parseData(text);
  if (!all) return errText('E_SCHEMA', 'slice richiede un risultato con data array');
  const data = all.slice(offset, offset + limit);
  return toolText(canonical({ data, offset, limit, total: all.length }) + '\n', false);
}

const notFound = () => errText('E_HANDLE', NOT_FOUND);

function releaseOp(op, session) {
  const r = session.store.release(op.handle, session.binding);
  return r.ok ? toolText(canonical({ released: true }) + '\n', false) : notFound();
}

function readOp(op, session) {
  const g = session.store.get(op.handle, session.binding, session.fingerprint);
  if (!g.ok) return errText(g.code, g.message);
  return op.op === 'get' ? toolText(g.text, false) : sliceOf(g.text, op);
}

function runHandleOp(op, session) {
  if (!session || !session.store || typeof op.handle !== 'string') return notFound();
  if (op.op === 'release') return releaseOp(op, session);
  if (op.op !== 'get' && op.op !== 'slice') return errText('E_SCHEMA', 'op deve essere get, slice o release');
  return readOp(op, session);
}

function runOptions(name, args, session) {
  return {
    root: session ? session.root : process.cwd(),
    validateOnly: name === 'ptc_validate',
    expect: expectOf(name, args),
    useWorker: true,
    source: 'mcp',
    handles: session ? session.handles : undefined,
    cache: session && name === 'ptc_run' ? session.cache || undefined : undefined,
    cacheDomain: session ? { worktree: session.binding.worktree, perms: session.binding.perms } : undefined,
  };
}

async function callTool(params, session) {
  const name = params && params.name;
  if (!isKnownTool(name)) return { invalid: `tool ignoto: ${String(name)}` };
  const args = argsOf(params);
  if (typeof args.plan !== 'string' || !args.plan) return { result: schemaError('plan deve essere una stringa JSON non vuota') };
  const plan = parsePlan(args.plan);
  const op = name === 'ptc_run' ? handleOpOf(plan) : null;
  if (op) return { result: runHandleOp(op, session) };
  if (plan !== undefined && !inScope(plan)) return { result: errText('E_SCOPE', SCOPE_MSG) };
  const r = await runPlan(args.plan, runOptions(name, args, session));
  return { result: toolText(r.stdout, r.exitCode !== 0) };
}

async function dispatch(msg, session = null) {
  const { id, method, params } = msg;
  if (method === 'initialize') return rpcResult(id, initialize(params));
  if (method === 'ping') return rpcResult(id, {});
  if (method === 'tools/list') return rpcResult(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const c = await callTool(params, session);
    return c.invalid ? rpcError(id, -32602, c.invalid) : rpcResult(id, c.result);
  }
  return rpcError(id, -32601, `metodo non supportato: ${String(method)}`);
}

const isRequest = (m) => m !== null && typeof m === 'object' && !Array.isArray(m) && typeof m.method === 'string';

const isClientReply = (m) => m !== null && typeof m === 'object' && !Array.isArray(m) && m.method === undefined && ('result' in m || 'error' in m);

// Restituisce la risposta da inviare oppure null (notifiche e risposte del client non vogliono risposta).
async function handleLine(line, run = dispatch) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return rpcError(null, -32700, 'JSON non valido');
  }
  if (isClientReply(msg)) return null;
  if (!isRequest(msg)) return rpcError(null, -32600, 'richiesta non valida');
  if (!('id' in msg)) return null;
  try {
    return await run(msg);
  } catch (e) {
    return rpcError(msg.id, -32603, 'errore interno');
  }
}

// Divide il flusso in righe. Oltre MAX_LINE risponde una sola volta e scarta fino al newline.
function createFramer(onLine, onTooLong) {
  let buf = '';
  let discarding = false;
  const takeLine = (i) => {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (discarding) discarding = false;
    else if (line.length > MAX_LINE) onTooLong();
    else onLine(line);
  };
  const guardOverflow = () => {
    if (buf.length > MAX_LINE && !discarding) { discarding = true; buf = ''; onTooLong(); } else if (discarding) buf = '';
  };
  return {
    feed(chunk) {
      buf += chunk;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) takeLine(i);
      guardOverflow();
    },
    // Durante lo scarto buf e sempre vuoto; lineDone ignora le righe vuote.
    end() { onLine(buf); },
  };
}

function startServer(input, output, session = null) {
  const send = (m) => { if (m) output.write(JSON.stringify(m) + '\n'); };
  const run = (m) => dispatch(m, session);
  const lineDone = (line) => { if (line.trim()) handleLine(line, run).then(send); };
  const framer = createFramer(lineDone, () => send(rpcError(null, -32600, 'messaggio oltre 1 MiB')));
  input.setEncoding('utf8');
  input.on('data', (chunk) => framer.feed(chunk));
  input.on('end', () => { framer.end(); if (session) session.clear(); });
}

if (require.main === module) {
  const on = ['on', '1', 'true'].includes(process.env.CARONTE_PTC_HANDLES);
  const cacheOn = cacheSwitch(process.env.CARONTE_PTC_CACHE);
  startServer(process.stdin, process.stdout, createSession({ enabled: on, cache: cacheOn, root: process.cwd() }));
}

module.exports = { startServer, handleLine, TOOLS, createSession, dispatch, runDescription, MCP_RECIPES };
