'use strict';

// Nucleo condiviso della registrazione MCP di progetto (.mcp.json e settings.local.json) per fsr-mcp.cjs e ptc-mcp.cjs.
const object = value => value && typeof value === 'object' && !Array.isArray(value);

// Un valore assente e ammesso; se presente deve essere un oggetto.
function requireObject(value, message) {
  if (value !== undefined && !object(value)) throw Error(message);
}

function checkedServers(existing) {
  requireObject(existing, '.mcp.json deve essere un oggetto JSON.');
  requireObject(existing?.mcpServers, 'mcpServers in .mcp.json deve essere un oggetto.');
  return existing?.mcpServers;
}

// Unisce la voce preservando gli altri server; ripara la voce se diversa.
function mergeMcp(server, existing, entry) {
  const servers = checkedServers(existing);
  return { ...existing, mcpServers: { ...servers, [server]: entry } };
}

// Opt-out: toglie la voce solo se coincide con quella scritta da Caronte; senza file non crea nulla.
function removeMcp(server, existing, entry) {
  const servers = checkedServers(existing);
  if (existing === undefined || JSON.stringify(servers?.[server]) !== JSON.stringify(entry)) return existing;
  const { [server]: removed, ...others } = servers;
  return { ...existing, mcpServers: others };
}

const arrayOr = (value, fallback) => (Array.isArray(value) ? value : fallback);

// Aggiunge le sole regole di lettura e l'abilitazione del server di progetto, senza duplicati.
function mergeSettings(server, allowRules, settings) {
  const permissions = object(settings.permissions) ? settings.permissions : {};
  const allow = arrayOr(permissions.allow, []);
  settings.permissions = { ...permissions, allow: [...allow, ...allowRules.filter(rule => !allow.includes(rule))] };
  const enabled = arrayOr(settings.enabledMcpjsonServers, []);
  settings.enabledMcpjsonServers = enabled.includes(server) ? enabled : [...enabled, server];
  return settings;
}

// Opt-out: toglie solo le regole e l'abilitazione di Caronte, lascia il resto e non crea chiavi assenti.
function removeSettings(server, allowRules, settings) {
  if (Array.isArray(settings.permissions?.allow)) {
    settings.permissions = { ...settings.permissions, allow: settings.permissions.allow.filter(rule => !allowRules.includes(rule)) };
  }
  if (Array.isArray(settings.enabledMcpjsonServers)) {
    settings.enabledMcpjsonServers = settings.enabledMcpjsonServers.filter(name => name !== server);
  }
  return settings;
}

function createRegistration(SERVER, READ_TOOLS) {
  const allowRules = READ_TOOLS.map(name => 'mcp__' + SERVER + '__' + name);
  return {
    SERVER,
    READ_TOOLS,
    allowRules,
    mergeMcp: (existing, entry) => mergeMcp(SERVER, existing, entry),
    removeMcp: (existing, entry) => removeMcp(SERVER, existing, entry),
    mergeSettings: settings => mergeSettings(SERVER, allowRules, settings),
    removeSettings: settings => removeSettings(SERVER, allowRules, settings),
  };
}

module.exports = createRegistration;
