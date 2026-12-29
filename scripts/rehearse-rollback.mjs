// Local rollback rehearsal with disposable containers and synthetic data. It never touches a hosted environment.
// Usage: node scripts/rehearse-rollback.mjs <candidate-tag> <previous-tag>
// Needs local images progress-api, progress-worker and progress-web with both tags.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, rmSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [candidate, previous] = process.argv.slice(2);
if (![candidate, previous].every(tag => /^[\w][\w.-]{0,127}$/.test(tag ?? ''))) throw new Error('Pass the candidate and previous image tags.');
const id = 'progress-rollback-' + randomBytes(5).toString('hex');
const folder = mkdtempSync(join(tmpdir(), id + '-'));
const password = randomBytes(18).toString('hex');
const containers = new Set();
const cookies = new Map();

/** Run a Docker command and return its output. */
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
/** Start one container of the rehearsal under a network alias. */
function start(name, image, ...options) {
  containers.add(name);
  docker('run', '--detach', '--name', `${id}-${name}`, '--network', id, '--network-alias', name, ...options, image);
}
/** Stop and remove one container of the rehearsal. */
function stop(name) {
  docker('rm', '--force', `${id}-${name}`);
  containers.delete(name);
}
/** Repeat a check until it returns a value, for up to a minute. */
async function until(what, check) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Timed out waiting for ' + what);
}
/** Start the API and the Worker with the given image tag, in the given order. */
function release(tag, order) {
  const settings = ['--env', `ConnectionStrings__DefaultConnection=Host=postgres;Database=proofpath;Username=proofpath;Password=${password}`,
    '--env', 'FileSecurity__Provider=DevelopmentOnly', '--env', 'Storage__PrivateRoot=/tmp/resumes', '--env', 'OpenAI__ApiKey='];
  const services = {
    worker: () => start('worker', `progress-worker:${tag}`, '--env', 'DOTNET_ENVIRONMENT=Development', ...settings),
    api: () => start('api', `progress-api:${tag}`, '--env', 'ASPNETCORE_ENVIRONMENT=Development', '--env', `Frontend__Origins__0=${origin}`, ...settings),
  };
  for (const name of order) services[name]();
}
/** Send a request through the gateway, keeping cookies and adding the CSRF token to writes. */
async function send(method, path, body) {
  const headers = { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; ') };
  if (method !== 'GET') {
    headers['X-CSRF-TOKEN'] = (await (await send('GET', '/api/v1/auth/csrf')).json()).token;
    headers.cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    headers['content-type'] = 'application/json';
  }
  const response = await fetch(origin + path, { method, headers, body: body && JSON.stringify(body) });
  for (const cookie of response.headers.getSetCookie()) {
    const [name, ...value] = cookie.split(';')[0].split('=');
    cookies.set(name, value.join('='));
  }
  return response;
}
/** Create a job and wait until the running Worker has attempted its analysis. */
async function workerProcessesNewJob(title) {
  const created = await send('POST', '/api/v1/jobs', { title, description: 'Synthetic rollback rehearsal. '.repeat(8) });
  assert.equal(created.status, 202, 'job creation');
  const { analysisJobId } = await created.json();
  const status = await until('the Worker', async () => {
    const value = await (await send('GET', `/api/v1/analysis-jobs/${analysisJobId}`)).json();
    return value.errorCode && value;
  });
  // Without an AI credential, this exact code proves that the Worker claimed and handled the job.
  assert.equal(status.errorCode, 'PROVIDER_NOT_CONFIGURED');
  return status.attempts;
}

let origin = 'http://localhost';
const result = { candidate, previous };
try {
  docker('network', 'create', id);
  start('postgres', 'postgres:18-alpine', '--env', 'POSTGRES_DB=proofpath', '--env', 'POSTGRES_USER=proofpath', '--env', `POSTGRES_PASSWORD=${password}`);
  await until('PostgreSQL', async () => docker('exec', `${id}-postgres`, 'pg_isready', '-h', '127.0.0.1', '-U', 'proofpath'));
  docker('run', '--rm', '--network', id, '--env', 'ASPNETCORE_ENVIRONMENT=Development', '--env', 'FileSecurity__Provider=DevelopmentOnly',
    '--env', 'Storage__PrivateRoot=/tmp/resumes', '--env',
    `ConnectionStrings__DefaultConnection=Host=postgres;Database=proofpath;Username=proofpath;Password=${password}`, `progress-api:${candidate}`, '--migrate');

  release(candidate, ['worker', 'api']);
  const gateway = readFileSync(new URL('../infra/codespaces/nginx.conf.template', import.meta.url), 'utf8').replaceAll('\r', '')
    .replace('  localhost 1;\n', '').replaceAll('__PROGRESS_HOST__', 'localhost');
  writeFileSync(join(folder, 'default.conf'), gateway);
  const web = tag => start('web', `progress-web:${tag}`, '--publish', '127.0.0.1::8080', '--volume', `${join(folder, 'default.conf')}:/etc/nginx/conf.d/default.conf:ro`);
  await until('the API', async () => docker('logs', `${id}-api`).includes('Application started'));
  web(candidate);
  origin = 'http://localhost:' + docker('port', `${id}-web`, '8080/tcp').split(':').pop();
  const ready = async () => (await fetch(origin + '/health/ready')).status === 200;
  await until('the candidate', ready);

  const account = { email: `${id}@example.test`, password: 'Synthetic.' + randomBytes(12).toString('hex') + 'A1!' };
  assert.equal((await send('POST', '/api/v1/auth/register', { ...account, firstName: 'Synthetic' })).status, 201);
  assert.equal((await send('POST', '/api/v1/auth/login', account)).status, 200);
  result.workerAttemptsBefore = await workerProcessesNewJob('Before rollback');

  stop('api'); stop('worker');
  // The opposite order gives the API a new address, as can happen on a real host.
  release(previous, ['api', 'worker']);
  await until('the previous API', async () => docker('logs', `${id}-api`).includes('Application started'));
  result.gatewayStatusBeforeRestart = (await fetch(origin + '/health/ready', { signal: AbortSignal.timeout(90_000) })).status;
  assert.notEqual(result.gatewayStatusBeforeRestart, 200, 'the rehearsal must reproduce the stale API address');
  // nginx resolves the API address only when it starts: the rollback is not complete without this step.
  stop('web'); web(previous);
  origin = 'http://localhost:' + docker('port', `${id}-web`, '8080/tcp').split(':').pop();
  await until('the previous version', ready);
  result.gatewayStatusAfterRestart = 200;

  assert.equal((await send('GET', '/api/v1/auth/me')).status, 200, 'the session survives the rollback');
  const jobs = await (await send('GET', '/api/v1/jobs')).json();
  assert.deepEqual(jobs.map(job => job.title), ['Before rollback'], 'the data survives the rollback');
  result.workerAttemptsAfter = await workerProcessesNewJob('After rollback');
  result.passed = true;
  console.log(JSON.stringify(result, null, 2));
} finally {
  for (const name of [...containers]) try { stop(name); } catch { /* Already gone. */ }
  try { docker('network', 'rm', id); } catch { /* Never created. */ }
  rmSync(folder, { recursive: true, force: true });
}
