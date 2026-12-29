import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { downloadFiles, dumpDatabase, open, pack, portableSchema, seal, verify } from './staging-backup.mjs';

const passphrase = 'synthetic-passphrase-only';
const key = 'a'.repeat(32);
const hasDocker = spawnSync('docker', ['version', '--format', '{{.Server.Os}}'], { encoding: 'utf8' }).stdout?.trim() === 'linux';

/** Run a Docker command and return its output, throwing on failure. */
function docker(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('a sealed backup hides its content and rejects a wrong passphrase or any change', () => {
  const sealed = seal(Buffer.from('private résumé'), passphrase);
  assert.equal(sealed.includes('private'), false);
  assert.equal(open(sealed, passphrase).toString(), 'private résumé');
  assert.throws(() => open(sealed, 'another-passphrase'), /Wrong passphrase/);
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => open(sealed, passphrase), /damaged/);
  assert.throws(() => open(Buffer.from('other file'), passphrase), /not a Progress backup/);
});

test('drops only the hosted column marker from the schema', () => {
  const kept = 'ALTER TABLE ONLY public."Jobs" ALTER COLUMN "Id" SET STATISTICS 10;\nALTER TABLE ONLY public."Jobs" ALTER COLUMN "Id" SET (n_distinct=5);\n';
  assert.equal(portableSchema(kept + 'ALTER TABLE ONLY public."Jobs" ALTER COLUMN "Id" SET (pg_attver=134525264);\n'), kept + '\n');
});

test('downloads every page of private files without following redirects', async () => {
  const names = Array.from({ length: 101 }, (_, index) => index.toString(16).padStart(32, '0'));
  const calls = [];
  const files = await downloadFiles({ origin: 'https://project.example', bucket: 'private', key: 'sb_secret_test' }, async (url, options) => {
    calls.push(options);
    assert.ok(url.startsWith('https://project.example/storage/v1/object/'));
    if (options.method !== 'POST') return new Response('file');
    const { offset, limit } = JSON.parse(options.body);
    return Response.json(names.slice(offset, offset + limit).map(name => ({ name })));
  });
  assert.equal(files.length, 101);
  assert.ok(calls.every(options => options.redirect === 'error' && options.headers.apikey === 'sb_secret_test' && !options.headers.Authorization));
});

test('fails when private storage refuses the request', async () => {
  await assert.rejects(downloadFiles({ origin: 'https://project.example', bucket: 'private', key: 'sb_secret_test' }, async () => new Response('', { status: 403 })), /403/);
});

test('dumps, encrypts and restores a database with row security and roles', { skip: !hasDocker && 'Docker is not running' }, async () => {
  const name = 'progress-backup-test-' + randomBytes(4).toString('hex');
  docker(['network', 'create', '--internal', name]);
  try {
    docker(['run', '--detach', '--name', name, '--network', name, '--env', 'POSTGRES_PASSWORD=synthetic-only', 'postgres:18-alpine']);
    for (let attempt = 0; spawnSync('docker', ['exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status !== 0; attempt++) {
      assert.ok(attempt < 60, 'source database did not start');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    docker(['exec', '-i', name, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-U', 'postgres'], `
      CREATE ROLE proofpath_api_runtime NOLOGIN; CREATE ROLE limited LOGIN PASSWORD 'synthetic-only';
      CREATE TABLE "Resumes"("Id" int PRIMARY KEY, "StorageKey" text NOT NULL);
      ALTER TABLE "Resumes" ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own ON "Resumes" TO proofpath_api_runtime USING ("Id" = 1);
      GRANT SELECT ON "Resumes" TO proofpath_api_runtime;
      INSERT INTO "Resumes" VALUES (1, '${key}'), (2, '${'b'.repeat(32)}');`);
    const source = { host: name, database: 'postgres', password: 'synthetic-only', network: name };
    const database = dumpDatabase({ ...source, user: 'postgres' });
    assert.deepEqual(database.rows, ['Resumes=2']);
    docker(['exec', name, 'psql', '-Xq', '-h', '127.0.0.1', '-U', 'postgres', '-c', 'GRANT SELECT ON "Resumes" TO limited']);
    assert.throws(() => dumpDatabase({ ...source, user: 'limited' }), /row-level security/, 'a partial dump must fail');

    const [file] = await downloadFiles({ origin: 'https://project.example', bucket: 'private', key: 'sb_secret_test' },
      async (_, options) => options.method === 'POST' ? Response.json([{ name: key }]) : new Response('file'));
    const result = await verify(pack({ ...database, files: [file] }, passphrase), passphrase);
    assert.equal(result.tables, 1);
    assert.equal(result.rows, 2);
    assert.equal(result.missingFiles, 1);
    await assert.rejects(verify(pack({ ...database, rows: ['Resumes=3'], files: [] }, passphrase), passphrase), /row counts differ/);
  } finally {
    spawnSync('docker', ['rm', '--force', '--volumes', name]);
    spawnSync('docker', ['network', 'rm', name]);
  }
});
