'use strict';
const os = require('node:os');
const path = require('node:path');
const fsrSetup = require('./fsr-setup.cjs');

// Registrazione di FastSkillRetrieval come server MCP "fsr" del progetto (.mcp.json), in modalità registry.
const SERVER = 'fsr';
const READ_TOOLS = ['search_capabilities', 'plan_capabilities', 'prepare_capability_use', 'load_capability', 'read_capability_resource', 'registry_diagnostics'];
// discover/inspect/submit/publish restano fuori dall'allow: richiedono la conferma dell'utente.
const allowRules = READ_TOOLS.map(name => 'mcp__' + SERVER + '__' + name);

// --source-root è la cartella dei pacchetti indicizzati: FSR rifiuta uno stato annidato nella root autorizzata, quindi non è la root del progetto.
function serverEntry(root, env = process.env, platform = process.platform, home = os.homedir()) {
  const location = fsrSetup.paths(env, home, platform, root);
  return {
    command: location.python,
    args: ['-I', '-m', 'fastskillretrieval', '--state', path.join(location.base, 'index', 'claude'),
      '--source-root', path.join(location.base, 'sources', 'claude'), '--registry', 'serve'],
    env: { FSR_HOME: location.base, PYTHONDONTWRITEBYTECODE: '1' },
  };
}

const object = value => value && typeof value === 'object' && !Array.isArray(value);

// Unisce la voce nel contenuto di .mcp.json preservando gli altri server; ripara la voce se diversa.
function mergeMcp(existing, entry) {
  if (existing !== undefined && !object(existing)) throw Error('.mcp.json deve essere un oggetto JSON.');
  const config = { ...existing };
  if (config.mcpServers !== undefined && !object(config.mcpServers)) throw Error('mcpServers in .mcp.json deve essere un oggetto.');
  config.mcpServers = { ...config.mcpServers, [SERVER]: entry };
  return config;
}

// Aggiunge in settings.local.json le sole regole di lettura e l'abilitazione del server di progetto, senza duplicati.
function mergeSettings(settings) {
  const permissions = object(settings.permissions) ? settings.permissions : {};
  const allow = Array.isArray(permissions.allow) ? permissions.allow : [];
  settings.permissions = { ...permissions, allow: [...allow, ...allowRules.filter(rule => !allow.includes(rule))] };
  const enabled = Array.isArray(settings.enabledMcpjsonServers) ? settings.enabledMcpjsonServers : [];
  settings.enabledMcpjsonServers = enabled.includes(SERVER) ? enabled : [...enabled, SERVER];
  return settings;
}

module.exports = { SERVER, READ_TOOLS, allowRules, serverEntry, mergeMcp, mergeSettings };
