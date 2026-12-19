'use strict';
const os = require('node:os');
const path = require('node:path');
const fsrSetup = require('./fsr-setup.cjs');
const createRegistration = require('./mcp-register.cjs');

// Registrazione di FastSkillRetrieval come server MCP "fsr" del progetto (.mcp.json), in modalità registry.
const SERVER = 'fsr';
// discover/inspect/submit/publish restano fuori dall'allow: richiedono la conferma dell'utente.
const READ_TOOLS = ['search_capabilities', 'plan_capabilities', 'prepare_capability_use', 'load_capability', 'read_capability_resource', 'registry_diagnostics'];
const { allowRules, mergeMcp, mergeSettings } = createRegistration(SERVER, READ_TOOLS);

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

module.exports = { SERVER, READ_TOOLS, allowRules, serverEntry, mergeMcp, mergeSettings };
