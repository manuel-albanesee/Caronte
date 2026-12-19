'use strict';
const path = require('node:path');
const createRegistration = require('./mcp-register.cjs');

// Registrazione del server MCP "ptc" (programmatic tool calling locale) in .mcp.json e settings.local.json.
// Stessa API di fsr-mcp.cjs, più removeMcp/removeSettings per l'opt-out CARONTE_PTC_MCP=off.
const SERVER = 'ptc';
const READ_TOOLS = ['ptc_run', 'ptc_validate'];
const { allowRules, mergeMcp, removeMcp, mergeSettings, removeSettings } = createRegistration(SERVER, READ_TOOLS);
const serverFile = 'tools/ptc-local/ptc-mcp-server.cjs';

// Il comando è "node" (non process.execPath): la voce resta stabile tra macchine e aggiornamenti di Node.
function serverEntry(root) {
  return { command: 'node', args: [path.join(root, serverFile)] };
}

module.exports = { SERVER, READ_TOOLS, allowRules, serverEntry, mergeMcp, removeMcp, mergeSettings, removeSettings };
