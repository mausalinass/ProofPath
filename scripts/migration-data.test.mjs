import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {inventory,pack,unpack} from './migration-data.mjs';

const pass='Synthetic-only-fixture-passphrase-2026';
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'progress-bundle-test-'));
  t.after(()=>{if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('progress-bundle-test-'))fs.rmSync(root,{recursive:true});});
  const source=path.join(root,'source');fs.mkdirSync(path.join(source,'objects','resumes'),{recursive:true});
  const key='abcdef0123456789abcdef0123456789',bytes=Buffer.from('synthetic resume');
  fs.writeFileSync(path.join(source,'database.dump'),'PGDMP synthetic-only fixture');
  fs.writeFileSync(path.join(source,'objects','resumes',key),bytes);
  fs.writeFileSync(path.join(source,'data-counts.json'),JSON.stringify({format:'progress-data-audit-v1',tableCounts:{Resumes:1},ownership:{matchOwnerMismatch:0},resumeFiles:[{key,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}]}));
  return {root,source,key};
}
test('encrypted round trip preserves exact bytes and never claims AWS recovery',async t=>{
  const {root,source,key}=fixture(t),archive=path.join(root,'data.progressbundle'),target=path.join(root,'restored');
  const result=await pack(source,archive,pass,'local-synthetic');assert.equal(result.awsRecovered,false);
  assert.ok(!fs.readFileSync(archive).includes(Buffer.from('synthetic resume')));
  assert.equal((await unpack(archive,target,pass)).verified,true);
  assert.deepEqual(fs.readFileSync(path.join(source,'objects/resumes',key)),fs.readFileSync(path.join(target,'objects/resumes',key)));
  await assert.rejects(()=>unpack(archive,target,pass),/Destination exists/);
  await assert.rejects(()=>pack(source,archive,pass,'local-synthetic'),/Destination exists/);
});
test('tampering and wrong key never extract any user-visible files',async t=>{
  const {root,source}=fixture(t),archive=path.join(root,'data.progressbundle');await pack(source,archive,pass,'local-synthetic');
  const target=path.join(root,'restored');await assert.rejects(()=>unpack(archive,target,pass+'wrong'));assert.ok(!fs.existsSync(target));
  const bytes=fs.readFileSync(archive);bytes[bytes.length-20]^=1;fs.writeFileSync(archive,bytes);
  await assert.rejects(()=>unpack(archive,target,pass));assert.ok(!fs.existsSync(target));
});
test('missing or modified resume blocks a purported complete backup',async t=>{
  const {source,key}=fixture(t);fs.writeFileSync(path.join(source,'objects/resumes',key),'modified');
  await assert.rejects(()=>inventory(source,'local-synthetic'),/missing or differs/);
});
test('foreign secrets, unknown provenance and ownership errors are rejected',async t=>{
  const {source}=fixture(t);await assert.rejects(()=>inventory(source,'aws-recovered'),/provenance/);
  fs.writeFileSync(path.join(source,'.env'),'do-not-package');await assert.rejects(()=>inventory(source,'local-synthetic'),/Unexpected input/);fs.unlinkSync(path.join(source,'.env'));
  const file=path.join(source,'data-counts.json'),counts=JSON.parse(fs.readFileSync(file));counts.ownership.matchOwnerMismatch=1;fs.writeFileSync(file,JSON.stringify(counts));
  await assert.rejects(()=>inventory(source,'local-synthetic'),/Ownership/);
});
test('links are rejected before traversing an external directory',async t=>{
  const {root,source}=fixture(t);const linked=path.join(source,'linked');
  try{fs.symlinkSync(root,linked,process.platform==='win32'?'junction':'dir');}catch(e){if(e.code==='EPERM'){t.skip('Host denies creation of test links');return;}throw e;}
  await assert.rejects(()=>inventory(source,'local-synthetic'),/Links and junctions/);
  fs.unlinkSync(linked);
});
test('private payloads cannot be written into the repository',async t=>{
  const {source}=fixture(t),repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  await assert.rejects(()=>pack(source,path.join(repo,'rejected.progressbundle'),pass,'local-synthetic'),/outside the repository/);
  assert.ok(!fs.existsSync(path.join(repo,'rejected.progressbundle')));
});
