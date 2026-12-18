import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

test('Codespaces resolves role-specific secrets literally and exposes only the private gateway', () => {
  const parent = resolve(tmpdir());
  const folder = mkdtempSync(join(parent, 'progress-codespaces-compose-'));
  try {
    const literal = 'synthetic-$dollar#hash"quote\\slash';
    writeFileSync(join(folder, 'api.env'), `ConnectionStrings__DefaultConnection=api-${literal}\n`);
    writeFileSync(join(folder, 'worker.env'), `ConnectionStrings__DefaultConnection=worker-${literal}\n`);
    writeFileSync(join(folder, 'supabase-ca.crt'), 'public synthetic CA');
    writeFileSync(join(folder, 'nginx.conf'), '# synthetic configuration');
    const read = (enabled) => JSON.parse(execFileSync('docker', ['compose', '-f', 'infra/codespaces/compose.yml', 'config', '--format', 'json'], {
      encoding: 'utf8', env: { ...process.env, PROGRESS_RUNTIME_DIR: folder, PROGRESS_PROCESSING_ENABLED: enabled },
      stdio: ['ignore', 'pipe', 'pipe'],
    }));
    const config = read('false');
    // Compose's rendered config doubles dollar signs so its own output can be re-read safely.
    const literalValue = value => value.replaceAll('$$', '$');
    assert.equal(literalValue(config.services.api.environment.ConnectionStrings__DefaultConnection), `api-${literal}`);
    assert.equal(literalValue(config.services.worker.environment.ConnectionStrings__DefaultConnection), `worker-${literal}`);
    assert.equal(config.services.worker.environment.Analysis__ProcessingEnabled, 'false');
    assert.equal(read('true').services.worker.environment.Analysis__ProcessingEnabled, 'true');
    for (const name of ['api', 'worker', 'clamav']) assert.equal(config.services[name].ports, undefined);
    assert.equal(config.services.web.ports.length, 1);
    assert.equal(config.services.web.ports[0].host_ip, '127.0.0.1');
    assert.equal(config.services.web.ports[0].target, 8080);
    assert.equal(Number(config.services.clamav.mem_limit), 4 * 1024 ** 3);
    assert.equal(config.services.api.volumes[0].read_only, true);
    assert.equal(config.services.web.build.args.VITE_API_URL, '');
  } finally {
    // Delete only the exact disposable test folder verified to reside in the OS temp directory.
    if (!resolve(folder).startsWith(parent + sep)) throw new Error('Unexpected temporary path');
    rmSync(folder, { recursive: true, force: true });
  }
});
