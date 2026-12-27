'use strict';
// Tabelle congelate della scelta dei test per i progetti JavaScript e TypeScript. Solo dati, nessun require.

function freezeEach(v) {
  return Array.isArray(v) ? v.map(freeze) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, freeze(x)]));
}

function freeze(v) {
  if (!v || typeof v !== 'object') return v;
  return Object.freeze(freezeEach(v));
}

// Estensioni seguite nel grafo degli import e foglie che non importano nulla
const FOLLOWED = ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'];
const LEAVES = ['.json', '.css', '.node'];

// Estensione scritta nell'import -> estensioni TypeScript che il runner prova
const TS_MAP = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };

// Parole nel testo di un test che lo rendono non analizzabile: il test si tiene
const OPAQUE = [
  'child_process', 'worker_threads', 'require(', 'import(', 'vi.mock', 'vi.doMock',
  'jest.mock', 'jest.doMock', 'requireActual', 'importActual', 'mock.module(', 'import.meta.glob',
];

// Config che possono rimappare gli import: nomi dei file (prefisso, qualunque estensione) e parole cercate nel testo
const REMAP_CONFIG = ['vitest.config', 'vite.config', 'vitest.workspace', 'jest.config'];
const REMAP_WORDS = ['alias', 'moduleNameMapper', 'resolver', 'resolveId', 'preset', 'setupFiles', 'globalSetup', 'projects'];
// Flag di node che cambiano la risoluzione dei moduli
const REMAP_FLAGS = ['--import=', '--require=', '-r=', '--loader=', '--experimental-loader='];

// Per ogni runner: token del testCommand, binario e pacchetto
const RUNNERS = {
  node: { prefix: ['node', '--test'], bin: null, pkg: null },
  vitest: { prefix: ['node', 'node_modules/vitest/vitest.mjs', 'run'], bin: 'node_modules/vitest/vitest.mjs', pkg: 'vitest' },
  jest: { prefix: ['node', 'node_modules/jest/bin/jest.js', '--runInBand', '--runTestsByPath'], bin: 'node_modules/jest/bin/jest.js', pkg: 'jest' },
  pytest: { prefix: ['python', '-m', 'pytest', '-p', 'no:cacheprovider'], bin: null, pkg: null },
  maven: { prefix: ['mvn', 'test'], bin: null, pkg: null },
};

module.exports = freeze({ FOLLOWED, LEAVES, TS_MAP, OPAQUE, REMAP_CONFIG, REMAP_WORDS, REMAP_FLAGS, RUNNERS });
