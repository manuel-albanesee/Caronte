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
module.exports = { classifyEffect };
