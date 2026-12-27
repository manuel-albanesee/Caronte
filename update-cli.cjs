'use strict';
// caronte update: applica il clone locale al progetto, poi aggiorna le dipendenze ufficiali, TLA+ e Z3.
const fs = require('node:fs');
const autoUpdate = require('./auto-update.cjs');
const { repairManagedEccRuntime } = require('./ecc-setup.cjs');
const { sync } = require('./.claude/routing/dependencies.cjs');
const { setupFormal } = require('./formal-setup.cjs');

const labels = { ecc: 'ECC', rtk: 'RTK', fsr: 'FastSkillRetrieval', headroom: 'Headroom', headroomCli: 'Headroom (uv)' };
function describe(name, status) {
  const label = labels[name] || name;
  if (status.changed) return label + ' aggiornato a ' + status.version + '.';
  if (status.error) return label + ': aggiornamento non riuscito (' + status.error + '). Resta in uso ' + (status.version ? 'la ' + status.version : 'la copia precedente') + '.';
  if (!status.version) return label + ': non gestito dal kit qui (assente o installato esternamente).';
  if (status.pending) return label + ' ' + status.version + ': ' + status.pending + ' disponibile ma non installato dal gestore pacchetti.';
  return label + ' ' + status.version + ': già all’ultima versione compatibile.';
}

function describeKit(root, kit, { updateMessage, installedRevision }) {
  return kit ? updateMessage(kit) : 'Kit già alla revisione ' + String(installedRevision(root) || 'sconosciuta').slice(0, 12) + ' del clone locale.';
}
function describeFormal(formal) {
  return formal.error ?? 'TLA+ e Z3: ' + (formal.status === 'installed' ? 'installati.' : 'già presenti e verificati.');
}
// Le dipendenze Node di ECC non bloccano il resto dell'aggiornamento: true se il ripristino è fallito.
function repairEcc(root, { repairManagedEccRuntime: repair }) {
  try {
    if (repair(root)) console.log('Caronte | Ripristinate le dipendenze Node di ECC.');
    return false;
  } catch (error) {
    console.error('Caronte | ' + error.message);
    return true;
  }
}
async function main(args, { cwd = process.cwd(), tools = { ...autoUpdate, repairManagedEccRuntime, sync, setupFormal } } = {}) {
  if (args.length) throw Error('caronte update non accetta opzioni.');
  const root = fs.realpathSync(cwd);
  if (!tools.hasInstallation(root)) throw Error('Caronte non è installato in ' + root + '. Esegui prima caronte install-project nella root del progetto.');
  console.log('Caronte | ' + describeKit(root, tools.updateProject(root), tools));
  const eccFailed = repairEcc(root, tools);
  const results = await tools.sync(root, { apply: Object.keys(labels) });
  for (const [name, status] of Object.entries(results)) console.log('Caronte | ' + describe(name, status));
  const formal = tools.setupFormal();
  console.log('Caronte | ' + describeFormal(formal));
  if (eccFailed || [formal, ...Object.values(results)].some(status => status.error)) process.exitCode = 1;
}
module.exports = { describe, main };
