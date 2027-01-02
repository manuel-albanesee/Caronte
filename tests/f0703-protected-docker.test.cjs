'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), path=require('node:path');
const {spawnSync}=require('node:child_process');
test('F07.03: isolamento Linux multi UID, approvazione admin e rifiuto worker',()=>{
 const repo=path.resolve(__dirname,'..'), tools=process.env.CARONTE_FORMAL_TOOLS;
 assert.ok(tools,'CARONTE_FORMAL_TOOLS richiesto');
 const script='mkdir -p /protected/catalog; chown 1001:1001 /protected/catalog; chmod 700 /protected/catalog; setpriv --reuid=1001 --regid=1001 --clear-groups node /source/tests/fixtures/f0703/multi-uid.cjs approve && setpriv --reuid=1002 --regid=1002 --clear-groups node /source/tests/fixtures/f0703/multi-uid.cjs worker && setpriv --reuid=1001 --regid=1001 --clear-groups node /source/tests/fixtures/f0703/multi-uid.cjs revoke';
 const r=spawnSync('docker',['run','--rm','--network','none','--read-only','--tmpfs','/protected:rw,mode=755','--tmpfs','/tmp:rw,mode=1777','--mount',`type=bind,src=${repo},dst=/source,readonly`,'--mount',`type=bind,src=${path.resolve(tools)},dst=/tools,readonly`,'-e','CARONTE_FORMAL_TOOLS=/tools','node:22-bookworm','sh','-ec',script],{encoding:'utf8',timeout:120000});
 assert.equal(r.status,0,`${r.error||''}\n${r.stdout}\n${r.stderr}`);
});
