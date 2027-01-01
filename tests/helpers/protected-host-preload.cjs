'use strict';
// Solo il processo figlio della fixture policy: nessuna modifica alle guardie di produzione.
const os = require('node:os');
const effects = require('../../.claude/routing/formal/effects.cjs');
os.userInfo = () => ({ homedir: process.env.CARONTE_TEST_PROTECTED_HOME });
effects.ensureEffect = () => {};
effects.checkEffect = () => {};
