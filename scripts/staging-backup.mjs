// Encrypted backup of the staging database and private files, plus an isolated restore check.
// Usage: node scripts/staging-backup.mjs create <file>   (asks for three hidden values)
//        node scripts/staging-backup.mjs verify <file>   (asks for the backup passphrase)
// Read-only on staging. Nothing is written to disk unencrypted and no secret is stored or printed.
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MAGIC = Buffer.from('PROGRESSBK1\n');
const IMAGE = 'postgres:18-alpine';
const KDF = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const MAX_BYTES = 200 * 1024 * 1024;
const ROLES = ['anon', 'authenticated', 'service_role', 'proofpath_api_runtime', 'proofpath_worker_runtime', 'progress_api', 'progress_worker', 'supabase_admin'];
const STAGING = {
  project: 'mwpnhippwihxdkggdlko',
  host: 'aws-0-us-west-2.pooler.supabase.com',
  bucket: 'progress-staging-resumes',
  ca: 'https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt',
  caHash: '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7',
};

/** Return the SHA-256 of some bytes in hexadecimal. */
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** Encrypt bytes with a passphrase (scrypt and AES-256-GCM). */
export function seal(plain, passphrase) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32, KDF), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

/** Decrypt a sealed backup; throws when the passphrase is wrong or the file was altered. */
export function open(sealed, passphrase) {
  const start = MAGIC.length;
  if (sealed.length < start + 44 || !sealed.subarray(0, start).equals(MAGIC)) throw new Error('This is not a Progress backup.');
  const part = (from, size) => sealed.subarray(start + from, start + from + size);
  const decipher = createDecipheriv('aes-256-gcm', scryptSync(passphrase, part(0, 16), 32, KDF), part(16, 12));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(part(28, 16));
  try {
    return Buffer.concat([decipher.update(sealed.subarray(start + 44)), decipher.final()]);
  } catch {
    throw new Error('Wrong passphrase or damaged backup.');
  }
}

/** Keep the lines that explain a failure, or the start of the text when none does. */
const failure = text => (text.split(/\r?\n/).filter(line => /error|fatal|denied/i.test(line)).join('\n') || text.trim()).slice(0, 600);

/** Run Docker with optional input and return its raw output; errors never include the environment. */
function docker(args, { input, env } = {}) {
  const result = spawnSync('docker', args, { input, env: { ...process.env, ...env }, maxBuffer: MAX_BYTES, windowsHide: true });
  if (result.status !== 0) throw new Error(`docker ${args[0]} failed: ${failure(String(result.stderr ?? result.error))}`);
  return result.stdout;
}

/** SQL that lists every application table with its exact row count. */
const COUNTS = `SELECT table_name || '=' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text
FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`;

/** Dump the public schema and count its rows through a disposable PostgreSQL client container. */
export function dumpDatabase({ host, port = 5432, user, database, password, ca, network }) {
  const name = 'progress-backup-' + randomBytes(5).toString('hex');
  const variables = { PGHOST: host, PGPORT: String(port), PGUSER: user, PGDATABASE: database, PGPASSWORD: password, PGCONNECT_TIMEOUT: '20' };
  if (ca) Object.assign(variables, { PGSSLMODE: 'verify-full', PGSSLROOTCERT: '/tmp/ca.crt' });
  docker(['run', '--detach', '--rm', '--name', name, ...(network ? ['--network', network] : []),
    ...Object.keys(variables).flatMap(key => ['--env', key]), '--entrypoint', 'sleep', IMAGE, '900'], { env: variables });
  try {
    if (ca) docker(['exec', '-i', name, 'sh', '-c', 'cat > /tmp/ca.crt'], { input: ca });
    const dump = docker(['exec', name, 'pg_dump', '--format=custom', '--schema=public', '--no-owner']);
    const rows = docker(['exec', name, 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', COUNTS]).toString().trim().split(/\r?\n/);
    return { dump, rows };
  } finally {
    spawnSync('docker', ['rm', '--force', name], { stdio: 'ignore', windowsHide: true });
  }
}

/** Download every private file from the bucket; the service key only travels to the project origin. */
export async function downloadFiles({ origin, bucket, key }, request = fetch) {
  const headers = { apikey: key, ...(key.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + key }) };
  const call = async (path, options = {}) => {
    const response = await request(`${origin}/storage/v1/${path}`, { ...options, redirect: 'error', headers: { ...headers, ...options.headers } });
    if (!response.ok) throw new Error(`Private storage answered ${response.status}.`);
    return response;
  };
  const files = [];
  for (let offset = 0; ; offset += 100) {
    const page = await (await call('object/list/' + bucket, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: 'resumes', limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }),
    })).json();
    for (const { name } of page) {
      if (!/^[0-9a-f]{32}$/i.test(name)) throw new Error('Unexpected object name in private storage.');
      const data = Buffer.from(await (await call(`object/authenticated/${bucket}/resumes/${name}`)).arrayBuffer());
      files.push({ name, sha256: sha256(data), data: data.toString('base64') });
    }
    if (page.length < 100) return files;
  }
}

/** Drop the hosted provider's internal column marker, which standard PostgreSQL rejects; everything else is kept. */
export const portableSchema = sql => sql.replace(/^ALTER TABLE ONLY \S+ ALTER COLUMN \S+ SET \(pg_attver=\d+\);\r?$/gm, '');

/** Pack a dump and files into one encrypted backup. */
export const pack = ({ dump, rows, files }, passphrase) =>
  seal(Buffer.from(JSON.stringify({ createdAt: new Date().toISOString(), rows, dumpSha256: sha256(dump), dump: dump.toString('base64'), files })), passphrase);

/** Restore a backup into an isolated container without network and compare rows and files. */
export async function verify(sealed, passphrase) {
  const backup = JSON.parse(open(sealed, passphrase).toString());
  const dump = Buffer.from(backup.dump, 'base64');
  if (sha256(dump) !== backup.dumpSha256) throw new Error('The database dump is damaged.');
  for (const file of backup.files)
    if (sha256(Buffer.from(file.data, 'base64')) !== file.sha256) throw new Error('A private file is damaged.');
  const name = 'progress-restore-' + randomBytes(5).toString('hex');
  docker(['run', '--detach', '--name', name, '--network', 'none', '--env', 'POSTGRES_PASSWORD', IMAGE], { env: { POSTGRES_PASSWORD: randomBytes(18).toString('hex') } });
  try {
    const sql = text => docker(['exec', '-i', name, 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-U', 'postgres'], { input: text }).toString().trim();
    await ready(name);
    sql(ROLES.map(role => `CREATE ROLE ${role} NOLOGIN;`).join('\n') + '\nDROP SCHEMA public CASCADE;');
    const schema = docker(['exec', '-i', name, 'pg_restore', '--no-owner', '--section=pre-data', '--file=-'], { input: dump }).toString();
    sql(portableSchema(schema));
    docker(['exec', '-i', name, 'pg_restore', '--exit-on-error', '--no-owner', '--section=data', '--section=post-data', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres'], { input: dump });
    const rows = sql(COUNTS).split(/\r?\n/);
    if (rows.join() !== backup.rows.join()) throw new Error('Restored row counts differ from the source.');
    const keys = sql(`SELECT "StorageKey" FROM public."Resumes" ORDER BY 1`).split(/\r?\n/).filter(Boolean);
    const stored = new Set(backup.files.map(file => file.name.toLowerCase()));
    return {
      createdAt: backup.createdAt, tables: rows.length, rows: rows.reduce((sum, row) => sum + Number(row.split('=')[1]), 0),
      files: backup.files.length, missingFiles: keys.filter(key => !stored.has(key.toLowerCase())).length,
    };
  } finally {
    spawnSync('docker', ['rm', '--force', '--volumes', name], { stdio: 'ignore', windowsHide: true });
  }
}

/** Wait until the restore container accepts connections, for up to a minute. */
async function ready(name) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (spawnSync('docker', ['exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { stdio: 'ignore', windowsHide: true }).status === 0) return;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('The restore database did not start.');
}

/** Ask for a value in the terminal without showing it. */
function ask(label) {
  if (!process.stdin.isTTY) throw new Error('Run this command in your own terminal.');
  process.stdout.write(label + ' (no se verá al escribir): ');
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = action => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', read);
      process.stdout.write('\n');
      action();
    };
    /** Collect typed or pasted characters until Enter. */
    const read = chunk => {
      for (const character of chunk) {
        if (character === '\u0003') return finish(() => reject(new Error('Cancelado.')));
        if (character === '\r' || character === '\n') return finish(() => (value ? resolve(value) : reject(new Error('Valor vacío.'))));
        if (character === '\b' || character === '\u007f') value = value.slice(0, -1);
        else if (character >= ' ') value += character;
      }
    };
    process.stdin.setEncoding('utf8');
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', read);
  });
}

/** Create the staging backup, or verify an existing one, from the command line. */
async function main([action, path]) {
  if (!['create', 'verify'].includes(action) || !path) throw new Error('Uso: node scripts/staging-backup.mjs create|verify <archivo>');
  docker(['version', '--format', '{{.Server.Version}}']);
  if (action === 'create') {
    if (existsSync(path)) throw new Error('El archivo ya existe; elige otro nombre.');
    const ca = Buffer.from(await (await fetch(STAGING.ca)).arrayBuffer());
    if (sha256(ca) !== STAGING.caHash) throw new Error('El certificado de Supabase no coincide con el revisado.');
    const password = await ask('Contraseña de la base de datos de Supabase');
    const key = await ask('Clave secreta de Supabase (sb_secret_...)');
    const passphrase = await ask('Contraseña nueva para la copia, de 16 caracteres o más');
    if (passphrase.length < 16) throw new Error('Usa al menos 16 caracteres.');
    if (await ask('Repite la contraseña de la copia') !== passphrase) throw new Error('Las contraseñas de la copia no coinciden.');
    console.log('Copiando la base de datos y los archivos...');
    const database = dumpDatabase({ host: STAGING.host, user: 'postgres.' + STAGING.project, database: 'postgres', password, ca });
    const files = await downloadFiles({ origin: `https://${STAGING.project}.supabase.co`, bucket: STAGING.bucket, key });
    const sealed = pack({ ...database, files }, passphrase);
    writeFileSync(path, sealed, { flag: 'wx', mode: 0o600 });
    console.log('Copia cifrada guardada. Probando la restauración...');
    console.log(JSON.stringify(await verify(readFileSync(path), passphrase)));
  } else {
    console.log(JSON.stringify(await verify(readFileSync(path), await ask('Contraseña de la copia'))));
  }
  console.log('Restauración comprobada.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  main(process.argv.slice(2)).catch(error => { console.error('Error: ' + error.message); process.exitCode = 1; });
