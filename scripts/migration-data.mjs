import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const magic=Buffer.from('PROGRESS-DATA-1\n');
const allowed=/^(database\.dump|data-counts\.json|objects\/resumes\/[a-f0-9]{32})$/;
const maxBytes=2*1024**3;
const repository=fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'));
/** Reject any migration path that resolves inside the repository. */
function privatePath(file) {
  const absolute=path.resolve(file),resolved=fs.existsSync(absolute)?fs.realpathSync(absolute):path.join(fs.realpathSync(path.dirname(absolute)),path.basename(absolute));
  const relative=path.relative(repository,resolved);
  if(relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw Error('Keep migration data outside the repository.');
}
/** Require a migration passphrase of at least 20 characters. */
function requirePass(pass) { if(typeof pass!=='string'||pass.length<20) throw Error('Provide a strong migration passphrase privately (at least 20 characters).'); }
/** Derive the 256-bit bundle key from the passphrase and salt. */
function derived(pass,salt) {return crypto.scryptSync(pass,salt,32,{N:32768,r:8,p:1,maxmem:128*1024**2});}
/** Return the SHA-256 hex digest of a file. */
async function hashFile(file) { const h=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))h.update(chunk);return h.digest('hex'); }
/** Require an ordinary file, never a link. */
function regular(file) {if(!fs.lstatSync(file).isFile()||fs.lstatSync(file).isSymbolicLink())throw Error('Migration inputs must be ordinary files, never links.');}
/** Require a destination that does not exist yet, outside the repository, creating its parent. */
function destination(file) {if(fs.existsSync(file))throw Error('Destination exists; nothing will be overwritten.');fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});privatePath(file);}

/** Validate a migration data folder against its database audit and return the bundle manifest. */
export async function inventory(source,origin) {
  if(!['local-synthetic','user-supplied-unverified'].includes(origin))throw Error('Explicit source provenance is required.');
  const root=fs.realpathSync(source);privatePath(root);const files=[];
  /** Collect the allowed files under a directory, rejecting links and unexpected entries. */
  async function walk(dir,prefix='') {
    for(const item of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      const relative=prefix+item.name,absolute=path.join(dir,item.name);
      if(fs.lstatSync(absolute).isSymbolicLink())throw Error('Links and junctions are forbidden in a data bundle.');
      if(item.isDirectory()) {
        if(!['objects','objects/resumes'].includes(relative))throw Error('Unexpected migration directory.');
        await walk(absolute,relative+'/');
      } else {
        if(!allowed.test(relative))throw Error('Unexpected input; secrets and unrelated files must not enter the bundle.');
        regular(absolute);files.push({path:relative,bytes:fs.statSync(absolute).size,sha256:await hashFile(absolute)});
      }
    }
  }
  await walk(root);
  for(const file of ['database.dump','data-counts.json'])if(!files.some(f=>f.path===file))throw Error('Database dump and data inventory are both required.');
  const counts=JSON.parse(fs.readFileSync(path.join(root,'data-counts.json'),'utf8'));
  if(counts.format!=='progress-data-audit-v1'||!counts.tableCounts||!Array.isArray(counts.resumeFiles))throw Error('Invalid database audit.');
  if(!counts.ownership||Object.values(counts.ownership).some(n=>n!==0))throw Error('Ownership inconsistencies must be resolved before packaging.');
  for(const object of counts.resumeFiles) {
    if(!/^[a-f0-9]{32}$/.test(object.key)||!Number.isSafeInteger(object.bytes)||object.bytes<0||!/^[a-f0-9]{64}$/i.test(object.sha256))throw Error('Invalid database file reference.');
    const file=files.find(f=>f.path==='objects/resumes/'+object.key);
    if(!file||file.bytes!==object.bytes||file.sha256!==object.sha256.toLowerCase())throw Error('A referenced resume is missing or differs from its stored digest.');
  }
  if(files.filter(f=>f.path.startsWith('objects/')).length!==new Set(counts.resumeFiles.map(f=>f.key)).size)throw Error('Unreferenced files are not imported automatically.');
  if(files.reduce((sum,f)=>sum+f.bytes,0)>maxBytes||files.length>10000)throw Error('Bundle exceeds the reviewed staging limits.');
  return {format:'progress-data-bundle-v1',createdAt:new Date().toISOString(),origin,awsRecovered:false,files};
}

/** Encrypt a validated data folder into a new bundle without overwriting anything. */
export async function pack(source,output,pass,origin) {
  requirePass(pass);destination(output);
  const manifest=await inventory(source,origin),salt=crypto.randomBytes(16),nonce=crypto.randomBytes(12);
  if(Buffer.byteLength(JSON.stringify(manifest))>1024**2-1)throw Error('Manifest exceeds reviewed staging limits.');
  const key=derived(pass,salt),cipher=crypto.createCipheriv('aes-256-gcm',key,nonce);
  const partial=output+'.'+crypto.randomUUID()+'.partial';
  let opened=false;
  try {
    const fd=fs.openSync(partial,'wx',0o600);opened=true;fs.writeSync(fd,Buffer.concat([magic,salt,nonce]));fs.closeSync(fd);
    /** Yield the manifest and file contents, failing if a source file changed. */
    async function* payload() {
      yield Buffer.from(JSON.stringify(manifest)+'\n');
      for(const file of manifest.files) {
        const h=crypto.createHash('sha256');let bytes=0;
        for await(const chunk of fs.createReadStream(path.join(source,file.path))) {h.update(chunk);bytes+=chunk.length;yield chunk;}
        if(bytes!==file.bytes||h.digest('hex')!==file.sha256)throw Error('Source changed while packaging; retry from a consistent copy.');
      }
    }
    await pipeline(Readable.from(payload()),cipher,fs.createWriteStream(partial,{flags:'a'}));
    fs.appendFileSync(partial,cipher.getAuthTag());
    // Hard-link creation is exclusive: a competing writer cannot be overwritten by rename.
    fs.linkSync(partial,output);fs.unlinkSync(partial);opened=false;
    return {format:manifest.format,origin:manifest.origin,awsRecovered:false,files:manifest.files.length,sha256:await hashFile(output)};
  } finally {key.fill(0);if(opened&&fs.existsSync(partial))fs.unlinkSync(partial);}
}

/** Authenticate, extract and verify a bundle into a new private directory. */
export async function unpack(archive,output,pass) {
  output=path.resolve(output);
  const ownedOutput=output;
  requirePass(pass);regular(archive);privatePath(archive);destination(output);
  const size=fs.statSync(archive).size,headerSize=magic.length+28;
  if(size<headerSize+16||size>maxBytes+2*1024**2)throw Error('Invalid encrypted bundle size.');
  const fd=fs.openSync(archive,'r'),header=Buffer.alloc(headerSize),tag=Buffer.alloc(16);
  try {fs.readSync(fd,header,0,header.length,0);fs.readSync(fd,tag,0,16,size-16);}finally{fs.closeSync(fd);}
  if(!header.subarray(0,magic.length).equals(magic))throw Error('Unsupported data bundle.');
  const key=derived(pass,header.subarray(magic.length,magic.length+16));
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,header.subarray(magic.length+16));decipher.setAuthTag(tag);
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'progress-verified-data-'));fs.chmodSync(scratch,0o700);
  const plaintext=path.join(scratch,'authenticated-payload');let created=false;
  try {
    // Do not extract any file until the entire GCM authentication tag has been verified.
    await pipeline(fs.createReadStream(archive,{start:headerSize,end:size-17}),decipher,fs.createWriteStream(plaintext,{flags:'wx',mode:0o600}));
    const handle=fs.openSync(plaintext,'r');let line=Buffer.alloc(0),offset=0;
    try {
      while(!line.includes(10)) {
        const chunk=Buffer.alloc(4096),n=fs.readSync(handle,chunk,0,chunk.length,offset);if(!n)throw Error('Missing bundle manifest.');
        line=Buffer.concat([line,chunk.subarray(0,n)]);offset+=n;if(line.length>1024**2)throw Error('Manifest exceeds limits.');
      }
    }finally{fs.closeSync(handle);}
    offset=line.indexOf(10)+1;const manifest=JSON.parse(line.subarray(0,offset-1).toString('utf8'));
    if(manifest.format!=='progress-data-bundle-v1'||!Array.isArray(manifest.files)||manifest.files.length>10000)throw Error('Invalid manifest.');
    const names=new Set();let total=0;
    for(const file of manifest.files) {
      if(!allowed.test(file.path)||names.has(file.path)||!Number.isSafeInteger(file.bytes)||file.bytes<0||!/^[a-f0-9]{64}$/.test(file.sha256))throw Error('Unsafe manifest entry.');
      names.add(file.path);total+=file.bytes;
    }
    if(total>maxBytes||offset+total!==fs.statSync(plaintext).size)throw Error('Payload length differs from the manifest.');
    fs.mkdirSync(output,{mode:0o700});created=true;
    for(const file of manifest.files) {
      const target=path.join(output,file.path);fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
      if(file.bytes)await pipeline(fs.createReadStream(plaintext,{start:offset,end:offset+file.bytes-1}),fs.createWriteStream(target,{flags:'wx',mode:0o600}));
      else fs.writeFileSync(target,'',{flag:'wx',mode:0o600});
      offset+=file.bytes;if(await hashFile(target)!==file.sha256)throw Error('Extracted file failed integrity verification.');
    }
    await inventory(output,manifest.origin);
    return {origin:manifest.origin,awsRecovered:false,files:manifest.files.length,verified:true};
  } catch(error) {
    // The destination was created by this invocation only. Never remove or alter caller-owned data.
    if(created&&path.resolve(output)===ownedOutput&&!fs.lstatSync(output).isSymbolicLink())fs.rmSync(ownedOutput,{recursive:true});
    throw error;
  } finally {key.fill(0);if(fs.existsSync(plaintext))fs.unlinkSync(plaintext);fs.rmdirSync(scratch);}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [command,source,output,origin]=process.argv.slice(2),pass=process.env.PROGRESS_MIGRATION_PASSPHRASE;
  const result=command==='pack'?await pack(source,output,pass,origin):command==='unpack'?await unpack(source,output,pass):null;
  if(!result)throw Error('Use pack SOURCE OUTPUT ORIGIN or unpack ARCHIVE NEW_DIRECTORY. Passphrase is environment-only.');
  console.log(JSON.stringify(result));
}
