#!/usr/bin/env node

const usage = 'Usage: caronte install-project [--dry-run | --verify] [--ecc-full]\n' +
  '        [--headroom-path=<executable>] [--ecc-path=<directory>]\n' +
  '        [--headroom-python[=<absolute-path>]]\n' +
  '       caronte start [--headroom-python[=<absolute-path>]] [Claude Code options]\n' +
  '       caronte update\n' +
  '       caronte isolate status|probe|enable|disable|run   (isolamento opt-in, mai attivo di default)\n' +
  '       caronte rollback [<backup>] [--dry-run]   (riporta i file del kit a prima dell\'ultima installazione)\n' +
  '       caronte formal doctor|budget|plan [--json]   (controlli formali: strumenti, budget e piani)\n' +
  'Installs Caronte, ECC, Headroom, and FastSkillRetrieval for the current project.\n' +
  'update applies the local Caronte clone to the current project, then updates ECC,\n' +
  'FastSkillRetrieval, and the project Headroom runtime from their official repositories;\n' +
  'it also updates an external Headroom installed with pip or uv.\n' +
  'start updates FastSkillRetrieval and Headroom (including the uv-installed CLI) before starting the proxy.';
const [command, ...flags] = process.argv.slice(2);

async function start(args) { return require('./headroom-setup.cjs').startHeadroom(process.cwd(), args); }

const helpFlags = ['--help', '-h'];
function wantsHelp() {
  return !command || helpFlags.includes(command) ||
    (command === 'install-project' && flags.some(flag => helpFlags.includes(flag)));
}

function assertClone() {
  const path = require('node:path');
  if (__dirname.split(path.sep).some(part => part.toLowerCase() === 'node_modules') &&
      !require('./auto-update.cjs').checkoutRevision()) {
    throw Error('Caronte risolve una copia npm separata. Esegui npm link dal clone Git che aggiorni con git pull.');
  }
}

function validInstall() {
  return command === 'install-project' && flags.every(flag => flag.startsWith('--'));
}

// Chiavi proprie: nomi ereditati come 'constructor' o '__proto__' non sono comandi.
const commands = new Map([
  ['start', () => start(flags)],
  ['update', () => require('./update-cli.cjs').main(flags)],
  ['isolate', () => { process.exitCode = require('./isolate-cli.cjs').main(flags); }],
  ['rollback', () => { process.exitCode = require('./rollback.cjs').main(flags); }],
  ['factory', () => { process.exitCode = require('./factory-cli.cjs').main(flags); }],
  ['formal', () => { process.exitCode = require('./formal-cli.cjs').main(flags); }],
]);

async function main() {
  if (wantsHelp()) {
    console.log(usage);
    return;
  }
  assertClone();
  if (commands.has(command)) {
    await commands.get(command)();
  } else if (!validInstall()) {
    console.error(usage);
    process.exitCode = 1;
  } else {
    await require('./install.cjs').cli([process.cwd(), ...flags]);
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
