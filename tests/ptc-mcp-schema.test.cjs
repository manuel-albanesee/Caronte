'use strict';
// Riduzione dello schema MCP (P1): i byte di tools/list devono scendere rispetto alla misura precedente la fase 04.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { canonical } = require('../tools/ptc-local/ptc-local.cjs');
const { TOOLS } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));

// Byte di canonical({tools: TOOLS}) misurati prima della modifica di ptc-mcp-server.cjs (fase 04).
// Fase 02_server: solo le tre ricette ammesse (icm_summary, file_stats, multi_grep), misurati 1398 byte, tetto = misura + margine (max 100).
// Prima (fase 01_adozione) il tetto era 2200 con 2122 byte; prima ancora 1448.
const BYTES_BEFORE = 1450;

test('tools/list: restano ptc_run e ptc_validate con plan obbligatorio', () => {
  assert.deepEqual(TOOLS.map((t) => t.name), ['ptc_run', 'ptc_validate']);
  for (const t of TOOLS) assert.deepEqual(t.inputSchema.required, ['plan']);
  assert.ok(TOOLS[0].inputSchema.properties.expect);
});

test('tools/list: byte ridotti rispetto a BYTES_BEFORE e le descrizioni citano la ricetta', () => {
  const after = Buffer.byteLength(canonical({ tools: TOOLS }));
  assert.ok(after < BYTES_BEFORE, `byte attuali ${after} non inferiori a ${BYTES_BEFORE}`);
  assert.match(TOOLS[0].description, /multi_grep/);
  assert.doesNotMatch(TOOLS[0].description, /grep_rank/);
  assert.match(TOOLS[0].description, /ptc_validate/);
});
