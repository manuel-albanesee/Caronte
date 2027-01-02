'use strict';
const fs=require('node:fs'),path=require('node:path'),store=require('../../../formal/experiments/maintenance/barrier.cjs');
const [mode,dir,signal,release]=process.argv.slice(2),orig=fs.renameSync;
fs.renameSync=(a,b)=>{if(mode==='crash'){orig(a,b);process.kill(process.pid,'SIGKILL');}fs.writeFileSync(signal,'held');while(!fs.existsSync(release))Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);return orig(a,b);};
if(mode==='admit')store.admit(dir,'r-one');else if(mode==='crash')store.suspend(dir);else throw Error('mode');
