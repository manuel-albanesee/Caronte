'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {verifiedTools} = require('./helpers/f0703-tools.cjs');
const {toolsRoot} = require('../tools/formal-tools/formal-tools.cjs');
test('F07.03 usa manifest standard oppure override esplicito, e rifiuta strumenti mancanti', t => {
 const source = fs.realpathSync(toolsRoot(process.env, os.homedir()));
 assert.equal(verifiedTools({CARONTE_FORMAL_TOOLS: source}, '/unused'), source);
 const home = fs.mkdtempSync(path.join(os.tmpdir(), 'f0703-home-'));
 t.after(() => fs.rmSync(home, {recursive:true,force:true}));
 fs.mkdirSync(path.join(home,'.caronte'), {recursive:true});
 fs.symlinkSync(source,path.join(home,'.caronte','formal-tools'),process.platform === 'win32' ? 'junction' : 'dir');
 assert.equal(verifiedTools({},home),source);
 assert.throws(() => verifiedTools({CARONTE_FORMAL_TOOLS:path.join(home,'missing')},home));
 const altered=path.join(home,'altered'); fs.mkdirSync(altered);
 fs.writeFileSync(path.join(altered,'manifest.json'),JSON.stringify({z3:{path:'z3',sha256:'0'.repeat(64)}}));
 fs.writeFileSync(path.join(altered,'z3'),'not the registered binary');
 assert.throws(() => verifiedTools({CARONTE_FORMAL_TOOLS:altered},home), /FV_Z3_ALTERED/);
});
test('F07.03 senza Docker fallisce in CI anche con skip locale richiesto', {skip: process.platform !== 'linux'}, () => {
 const testFile=path.join(__dirname,'f0703-protected-docker.test.cjs');
 const env={...process.env,PATH:'',CI:'true',CARONTE_F0703_SKIP_NO_DOCKER:'1'};
 delete env.NODE_TEST_CONTEXT;
 const r=spawnSync(process.execPath,['--test',testFile],{env,encoding:'utf8',timeout:30000});
 assert.equal(r.status,1,`${r.stdout}\n${r.stderr}`);
 assert.match(r.stdout+r.stderr,/Docker richiesto/);
 assert.doesNotMatch(r.stdout+r.stderr,/skip locale esplicito/);
});
