'use strict';
// caronte rollback [<backup>] [--dry-run]: riporta i file del kit a com'erano prima di un'installazione.
// Controlla tutto prima di scrivere. Non tocca le dipendenze sulla macchina né lo stato delle deleghe.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { filePath } = require('./.claude/routing/icm.cjs');
const { readGrant } = require('./.claude/routing/state.cjs');
const { atomicWrite } = require('./install.cjs');
const { canonicalRoot } = require('./repository-setup.cjs');
const { withInstallLock } = require('./auto-update.cjs');

const BACKUPS = '.claude-routing-backups';
const USAGE = 'Uso: caronte rollback [<backup>] [--dry-run]';
const KEPT = 'Restano come sono le dipendenze (ECC, Headroom, FastSkillRetrieval, TLA+ e Z3) e lo stato delle deleghe, del budget e dell\'autopilota: una versione precedente del kit può non leggerlo.';
const NAME = /^[\w.-]+$/;
const MESSAGES = {
  ROLLBACK_NONE: () => 'Nessun backup di un\'installazione in ' + BACKUPS + '.',
  ROLLBACK_PATH: () => 'Il backup deve essere il nome di una cartella in ' + BACKUPS + '.',
  ROLLBACK_LEGACY: () => 'Backup senza impronte, creato da una versione precedente: va ripristinato a mano.',
  ROLLBACK_CHANGED: files => 'File modificati dopo l\'installazione, nessun ripristino: ' + files.join(', ') + '.',
  ROLLBACK_ACTIVE: () => 'C\'è una delega aperta: chiudila con review o discard prima del ripristino.',
};
const sha = buffer => crypto.createHash('sha256').update(buffer).digest('hex');
const contentOf = file => { try { return fs.readFileSync(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
const digest = file => { const content = contentOf(file); return content && sha(content); };
const refuse = (code, files = []) => ({ refused: { code, files, message: MESSAGES[code](files) } });

function manifestOf(root, name) {
  const text = contentOf(path.join(root, BACKUPS, name, 'manifest.json'));
  return text && JSON.parse(text.toString('utf8'));
}
// Senza nome vale l'installazione più recente; le cartelle hanno la data nel nome.
function pickBackup(root, wanted) {
  if (wanted !== undefined) return NAME.test(wanted) && !/^\.+$/.test(wanted) ? { name: wanted, manifest: manifestOf(root, wanted) } : null;
  const folder = path.join(root, BACKUPS);
  const names = fs.existsSync(folder) ? fs.readdirSync(folder).filter(name => NAME.test(name) && !name.startsWith('.')).sort().reverse() : [];
  const all = names.map(name => ({ name, manifest: manifestOf(root, name) })).filter(item => item.manifest);
  return all.find(item => item.manifest.version === 2) ?? all[0] ?? { manifest: null };
}
function openGrant(root) {
  const result = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8', windowsHide: true });
  return result.status === 0 && readGrant(path.join(result.stdout.trim(), 'claude-routing-work')) !== null;
}
// Ogni file deve essere come l'ha lasciato l'installazione (da ripristinare) oppure già com'era prima (niente da fare).
function actionOf(root, folder, { path: rel, existed, installed }) {
  const file = filePath(root, rel), saved = existed ? digest(filePath(root, folder + '/' + rel, true)) : null, now = digest(file);
  if (now === saved) return null;
  if (now !== installed) return { path: rel, op: 'conflict' };
  return { path: rel, op: existed ? 'restore' : 'remove' };
}
function planRollback(target, { backup } = {}) {
  const root = canonicalRoot(target), picked = pickBackup(root, backup);
  if (!picked) return refuse('ROLLBACK_PATH');
  if (!picked.manifest) return refuse('ROLLBACK_NONE');
  if (picked.manifest.version !== 2) return refuse('ROLLBACK_LEGACY');
  if (openGrant(root)) return refuse('ROLLBACK_ACTIVE');
  const folder = BACKUPS + '/' + picked.name;
  const actions = picked.manifest.entries.map(entry => actionOf(root, folder, entry)).filter(Boolean);
  const changed = actions.filter(action => action.op === 'conflict').map(action => action.path);
  return changed.length ? refuse('ROLLBACK_CHANGED', changed) : { root, backup: picked.name, folder, actions };
}
function apply({ root, folder, actions }) {
  for (const { path: rel, op } of actions) {
    const file = filePath(root, rel);
    if (op === 'remove') fs.rmSync(file);
    else {
      const saved = path.join(root, folder, rel);
      atomicWrite(file, fs.readFileSync(saved), fs.statSync(saved).mode);
    }
  }
}
function rollback(target, { backup, dry = false } = {}) {
  const first = planRollback(target, { backup });
  if (first.refused || dry) return first;
  // Ricalcolato sotto lock: un'installazione partita nel frattempo cambierebbe i file.
  return withInstallLock(first.root, () => {
    const plan = planRollback(target, { backup });
    if (plan.refused) return plan;
    apply(plan);
    return { ...plan, applied: true };
  });
}
function describe({ refused, backup, actions, applied }) {
  if (refused) return refused.code + ': ' + refused.message;
  if (!actions.length) return 'Già ripristinato: i file coincidono con il backup ' + backup + '.';
  const verb = applied ? 'Ripristinati ' : 'Da ripristinare: ';
  return [verb + actions.length + ' file dal backup ' + backup + '.', ...actions.map(({ path: rel, op }) => '  ' + (op === 'remove' ? 'rimosso ' : 'ripristinato ') + rel), KEPT].join('\n');
}
// Uscite: 0 ripristinato o niente da fare, 1 rifiutato, 2 uso errato.
function main(args, { root = process.cwd(), out = console.log, err = console.error } = {}) {
  const dry = args.includes('--dry-run'), names = args.filter(arg => arg !== '--dry-run');
  if (names.length > 1 || names.some(name => name.startsWith('-'))) { err(USAGE); return 2; }
  const result = rollback(root, { backup: names[0], dry });
  (result.refused ? err : out)(describe(result));
  return result.refused ? 1 : 0;
}
module.exports = { planRollback, rollback, describe, main };
