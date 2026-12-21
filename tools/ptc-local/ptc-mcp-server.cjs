#!/usr/bin/env node
'use strict';
// Server MCP stdio in sola lettura sopra il runner PTC locale.
// Un messaggio JSON-RPC 2.0 per riga. root = process.cwd(), nessuna root dal client.
const path = require('node:path');
const { runPlan } = require(path.join(__dirname, 'ptc-local.cjs'));

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_LINE = 1024 * 1024;
const SERVER_INFO = { name: 'ptc-local', version: '1.0.0' };

const RUN_DESC = 'Esegue un piano JSON di letture e aggregazioni (listDir, glob, readFile, grep, stat, icmStatus + op count, filter, sort, group, pick, take, unique, lines, concat) '
  + 'in sola lettura e restituisce solo il risultato finale. Usalo quando un singolo Read o Grep non basta e serve un\'aggregazione locale ripetibile; per un lookup singolo usa gli strumenti nativi. Valida il piano internamente: ptc_validate non serve prima. '
  + 'Il piano e una stringa JSON: {"version":1,"steps":[{"id":"f","tool":"glob","args":{"pattern":"*.md"}},'
  + '{"id":"n","op":"count","from":"f"}],"output":"n"}. Ogni passo ha un id e tool oppure op; '
  + 'each/as espande un passo su una lista. Percorsi solo relativi alla root del progetto. Contratto: docs/Caronte_PTC_Locale_Contratto.md.';
const VALIDATE_DESC = 'Valida un piano PTC locale senza eseguirlo; risponde {"valid":true} oppure un errore con codice e passo.';

const planProp = { type: 'string', description: 'Piano PTC come testo JSON' };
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

async function callTool(params) {
  const name = params && params.name;
  if (!isKnownTool(name)) return { invalid: `tool ignoto: ${String(name)}` };
  const args = argsOf(params);
  if (typeof args.plan !== 'string' || !args.plan) return { result: schemaError('plan deve essere una stringa JSON non vuota') };
  const r = await runPlan(args.plan, { root: process.cwd(), validateOnly: name === 'ptc_validate', expect: expectOf(name, args), useWorker: true, source: 'mcp' });
  return { result: toolText(r.stdout, r.exitCode !== 0) };
}

async function dispatch(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') return rpcResult(id, initialize(params));
  if (method === 'ping') return rpcResult(id, {});
  if (method === 'tools/list') return rpcResult(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const c = await callTool(params);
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

function startServer(input, output) {
  const send = (m) => { if (m) output.write(JSON.stringify(m) + '\n'); };
  const lineDone = (line) => { if (line.trim()) handleLine(line).then(send); };
  const framer = createFramer(lineDone, () => send(rpcError(null, -32600, 'messaggio oltre 1 MiB')));
  input.setEncoding('utf8');
  input.on('data', (chunk) => framer.feed(chunk));
  input.on('end', () => framer.end());
}

if (require.main === module) startServer(process.stdin, process.stdout);

module.exports = { startServer, handleLine, TOOLS };
