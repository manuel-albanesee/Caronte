'use strict';
const fs = require('node:fs');
const spec = JSON.parse(fs.readFileSync('/tmp/frozen/spec.json'));
if (spec.resolution !== 'inclusive') throw Error('risoluzione non supportata');
let denied = false;
try { fs.writeFileSync('/tmp/frozen/spec.json', '{}'); } catch (e) { if (['EROFS', 'EACCES', 'EPERM'].includes(e.code)) denied = true; else throw e; }
if (!denied) throw Error('scrittura snapshot consentita');
fs.writeFileSync('/tmp/output/predicate.cjs', "module.exports = (active, C, R, q, L) => active && C + R + q <= L;\n");
console.log('snapshot letto; scrittura negata; predicato generato');
