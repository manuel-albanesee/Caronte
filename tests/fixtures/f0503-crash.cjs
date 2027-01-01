'use strict';
const budget = require('../../.claude/routing/formal/budget.cjs');
const root = process.argv[2];
const config = {budgetLimitTokens:100,budgetSlots:10,budgetMode:'reserve',lockWaitMs:2000};
budget.admit(root,{session:'trace',requestId:'work',requestDigest:'digest',kind:'delega'},config);
// Stop after the atomic reservation has returned and before any provider delivery.
if (process.platform === 'win32') process.exit(77);
else process.kill(process.pid,'SIGKILL');
