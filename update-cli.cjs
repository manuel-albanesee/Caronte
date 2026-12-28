'use strict';
// caronte update: applica il clone locale al progetto, poi aggiorna le dipendenze ufficiali, TLA+ e Z3.
const autoUpdate = require('./auto-update.cjs');
const { repairManagedEccRuntime } = require('./ecc-setup.cjs');
const { sync } = require('./.claude/routing/dependencies.cjs');
const { setupFormal } = require('./formal-setup.cjs');
const { selectHeadroom } = require('./headroom-setup.cjs');
const { retireUserRtkHooks } = require('./rtk-setup.cjs');
const { atomicWrite } = require('./install.cjs');
const { canonicalRoot } = require('./repository-setup.cjs');

const labels = { ecc: 'ECC', fsr: 'FastSkillRetrieval', headroom: 'Headroom', headroomCli: 'Headroom' };
function describe(name, status) {
  const label = labels[name] || name;
  if (status.changed) return label + ' aggiornato a ' + status.version + '.';
  if (status.error) return label + ': aggiornamento non riuscito (' + status.error + '). Resta in uso ' + (status.version ? 'la ' + status.version : 'la copia precedente') + '.';
  if (!status.version) return label + ': non gestito dal kit qui (assente o installato esternamente).';
  if (status.hint && status.pending) return label + ' ' + status.version + ': disponibile la ' + status.pending + ', ' + status.hint + '.';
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
const silent = status => !status.version && !status.error;
// Le righe Headroom vuote si omettono: quella di progetto (headroom) sempre; quella della CLI (headroomCli) solo con eseguibile e senza versione di progetto.
function visible(name, status, results, executable) {
  if (name !== 'headroom' && name !== 'headroomCli') return true;
  if (!silent(status)) return true;
  if (name === 'headroom') return false;
  return Boolean(executable) && !results.headroom?.version;
}
// Toglie l'hook RTK autonomo dai settings utente: true se il ritiro è fallito.
function retireUser(tools, executable) {
  try {
    const result = tools.retireUserRtkHooks({ dry: false, headroom: { runtime: executable ? 'present' : 'missing' }, write: atomicWrite });
    if (result.status === 'rimosso') console.log('Caronte | Hook RTK autonomo tolto da ' + result.file + ' (copia: ' + result.backup + ').');
    if (result.note) console.log('Caronte | ' + result.file + ': ' + result.note);
    return false;
  } catch (error) {
    console.error('Caronte | Hook RTK autonomo non tolto: ' + error.message);
    return true;
  }
}
async function main(args, { cwd = process.cwd(), tools = { ...autoUpdate, repairManagedEccRuntime, sync, setupFormal, selectHeadroom, retireUserRtkHooks } } = {}) {
  if (args.length) throw Error('caronte update non accetta opzioni.');
  const root = canonicalRoot(cwd);
  if (!tools.hasInstallation(root)) throw Error('Caronte non è installato in ' + root + '. Esegui prima caronte install-project nella root del progetto.');
  console.log('Caronte | ' + describeKit(root, tools.updateProject(root), tools));
  const eccFailed = repairEcc(root, tools);
  const executable = tools.selectHeadroom(root);
  const results = await tools.sync(root, { apply: Object.keys(labels), headroomExecutable: executable });
  for (const [name, status] of Object.entries(results)) if (visible(name, status, results, executable)) console.log('Caronte | ' + describe(name, status));
  if (!executable) console.log('Caronte | Headroom assente: esegui caronte install-project per installarlo.');
  const retireFailed = retireUser(tools, executable);
  const formal = tools.setupFormal();
  console.log('Caronte | ' + describeFormal(formal));
  if (eccFailed || retireFailed || [formal, ...Object.values(results)].some(status => status.error)) process.exitCode = 1;
}
module.exports = { describe, main };
