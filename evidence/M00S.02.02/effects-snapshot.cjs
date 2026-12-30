'use strict';
// La classificazione usa i nomi del canale host, non il testo arbitrario dei comandi.
// La shell resta protetta anche quando sembra eseguire un test o una lettura.
const kinds = Object.freeze({
  Read: 'read', Glob: 'read', Grep: 'read',
  Write: 'edit', Edit: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit',
  Bash: 'shell', PowerShell: 'shell',
  'host.test': 'test', 'host.apply': 'patch', 'host.commit': 'commit', 'host.deploy': 'deploy',
});
function classifyEffect(name) {
  const kind = Object.hasOwn(kinds, name) ? kinds[name] : 'unknown';
  return { kind, protected: kind !== 'read' };
}
function assertEffect(policy, verifier, name) {
  if (!classifyEffect(name).protected) return;
  if (!policy?.canWrite) throw Object.assign(Error('Operazione protetta negata: policy host non valida o non in enforce.'), { code: 'FV_WRITE_POLICY' });
  if (!verifier?.file || verifier.code) throw Object.assign(Error('Operazione protetta negata: verificatore non disponibile.'), { code: 'FV_WRITE_VERIFIER' });
}
function ensureEffect(root, name) {
  const os = require('node:os');
  const { loadPolicy } = require('./config.cjs');
  const { locateZ3 } = require('./z3.cjs');
  // Nessuna selezione del verificatore tramite variabili del processo worker.
  const policy = loadPolicy({ root });
  const verifier = locateZ3({ env: {}, home: os.userInfo().homedir });
  assertEffect(policy, verifier, name);
}
module.exports = { classifyEffect, assertEffect, ensureEffect };
