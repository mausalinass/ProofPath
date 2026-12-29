// Local disposable proxy smoke test. No Supabase connection or real credentials.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import http from 'node:http';

const parent = resolve(tmpdir());
const folder = mkdtempSync(join(parent, 'progress-gateway-smoke-'));
const project = `progress-gateway-smoke-${process.pid}`;
const host = 'synthetic-8080.app.github.dev';
/** Run Docker Compose against the disposable smoke-test project. */
const compose = (...args) => execFileSync('docker', ['compose', '-p', project, '-f', join(folder, 'compose.json'), ...args],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
/** GET a URL with the given headers and resolve its status, headers and body. */
const get = (address, path, headers) => new Promise((accept, reject) => {
  const request = http.get(`http://${address}${path}`, { headers }, response => {
    let body = '';
    response.setEncoding('utf8');
    response.on('data', chunk => { body += chunk; });
    response.on('end', () => accept({ status: response.statusCode, headers: response.headers, body }));
  });
  request.setTimeout(3000, () => request.destroy(new Error('Synthetic gateway timeout')));
  request.on('error', reject);
});
try {
  writeFileSync(join(folder, 'nginx.conf'), readFileSync('infra/codespaces/nginx.conf.template', 'utf8').replaceAll('__PROGRESS_HOST__', host));
  writeFileSync(join(folder, 'echo.py'), `from http.server import BaseHTTPRequestHandler, HTTPServer
import json
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200)
  self.send_header('Content-Type', 'application/json')
  self.end_headers()
  self.wfile.write(json.dumps(dict(self.headers)).encode())
 def log_message(self, *args): pass
HTTPServer(('0.0.0.0',8080),Handler).serve_forever()
`);
  writeFileSync(join(folder, 'compose.json'), JSON.stringify({ services: {
    api: { image: 'python:3.13-alpine', command: ['python', '/test/echo.py'], volumes: [{ type: 'bind', source: folder, target: '/test', read_only: true }] },
    web: { image: process.env.PROGRESS_GATEWAY_IMAGE || 'progress-web:codespaces-staging', depends_on: ['api'],
      ports: ['127.0.0.1::8080'], volumes: [{ type: 'bind', source: join(folder, 'nginx.conf'), target: '/etc/nginx/conf.d/default.conf', read_only: true }] },
  }}));
  compose('up', '-d', '--no-build', '--wait');
  const address = compose('port', 'web', '8080').trim();
  const headers = { Host: host, 'X-Forwarded-Proto': 'http', 'CloudFront-Forwarded-Proto': 'http',
    'X-Forwarded-For': '198.51.100.99', 'X-Forwarded-Host': 'evil.example', Forwarded: 'host=evil.example;proto=http' };
  let response;
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      response = await get(address, '/api/proxy-test', headers);
      if (response.status === 200) break;
    } catch { /* fresh disposable containers can need a moment to bind */ }
    await new Promise(r => setTimeout(r, 300));
  }
  assert.equal(response?.status, 200);
  const received = JSON.parse(response.body);
  assert.equal(received.Host, host);
  assert.equal(received['X-Forwarded-Proto'], 'https');
  assert.notEqual(received['X-Forwarded-For'], '198.51.100.99');
  for (const name of ['CloudFront-Forwarded-Proto', 'X-Forwarded-Host', 'Forwarded']) assert.equal(received[name], undefined);
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  const home = await get(address, '/', { Host: host });
  assert.equal(home.status, 200);
  assert.match(home.body, /<html/);
  await assert.rejects(get(address, '/api/proxy-test', { Host: 'evil.example' }));
  console.log('PASS: real nginx serves frontend, rejects foreign Host and overwrites spoofed proxy headers. Synthetic upstream only.');
} finally {
  try { compose('down', '--timeout', '5'); } catch { console.error('Check disposable project cleanup: ' + project); }
  if (!resolve(folder).startsWith(parent + sep)) throw new Error('Unexpected temporary path');
  rmSync(folder, { recursive: true, force: true });
}
