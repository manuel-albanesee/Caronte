'use strict';
// Controlla la prova Lean: compila, usa solo gli assiomi del nucleo e stampa gli stessi vettori registrati.
// Uso: node formal/lean/check.cjs (richiede Lean 4 nella versione di lean-toolchain; vedi formal/README.md)
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ALLOWED = ['propext', 'Quot.sound', 'Classical.choice'];
const lake = (dir, args) => spawnSync('lake', args, { cwd: dir, encoding: 'utf8', timeout: 900000, maxBuffer: 1 << 26, windowsHide: true });
const lines = text => text.replace(/\r\n/g, '\n').trimEnd();

// Una riga per teorema: gli assiomi elencati, oppure «does not depend on any axioms».
function axiomProblems(wanted, output) {
  const found = new Map([...output.matchAll(/^'([^']+)' (?:does not depend on any axioms|depends on axioms: \[([^\]]*)\])$/gm)]
    .map(([, name, list]) => [name, list ? list.split(/,\s*/) : []]));
  return wanted.flatMap(name => {
    const used = found.get(name);
    if (!used) return ['teorema non controllato: ' + name];
    const extra = used.filter(axiom => !ALLOWED.includes(axiom));
    return extra.length ? [name + ' usa assiomi non ammessi: ' + extra.join(', ')] : [];
  });
}
function check({ dir = __dirname, run = lake } = {}) {
  const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
  const step = (label, args, problemsOf) => {
    const result = run(dir, args);
    if (result.error) return [label + ': ' + result.error.message];
    return result.status === 0 ? problemsOf(result.stdout) : [label + ': uscita ' + result.status + '\n' + result.stdout + result.stderr];
  };
  const wanted = [...read('Check.lean').matchAll(/^#print axioms (\S+)\s*$/gm)].map(match => match[1]);
  const build = step('compilazione', ['build'], output => (/declaration uses 'sorry'/.test(output) ? ['la prova contiene passaggi saltati'] : []));
  if (build.length) return build;
  return [
    ...(wanted.length ? step('assiomi', ['env', 'lean', 'Check.lean'], output => axiomProblems(wanted, lines(output))) : ['Check.lean non elenca nessun teorema']),
    ...step('vettori ammissione', ['exe', 'admissionVectors'], output => (lines(output) === lines(read('admission-vectors.json')) ? [] : ['admission-vectors.json non coincide con il modello'])),
    ...step('vettori', ['exe', 'vettori'], output => (lines(output) === lines(read('vectors.json')) ? [] : ['vectors.json non coincide con il modello: rigeneralo con lake exe vettori > vectors.json'])),
  ];
}
function main({ out = console.log, err = console.error, ...options } = {}) {
  const problems = check(options);
  problems.forEach(problem => err(problem));
  if (!problems.length) out('Prova Lean valida: teoremi compilati, solo assiomi del nucleo, vettori aggiornati.');
  return problems.length ? 1 : 0;
}
module.exports = { axiomProblems, check, main };
if (require.main === module) process.exitCode = main();
