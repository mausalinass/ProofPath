import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVercelConfig, createCodespacesVercelConfig } from './prepare-portable-staging.mjs';

test('same-origin API and health routes precede the SPA fallback, without caching or client credentials',()=>{
  const config=createVercelConfig('https://synthetic.up.railway.app');
  assert.equal(config.rewrites[0].source,'/api/:path*');
  assert.equal(config.rewrites[0].destination,'https://synthetic.up.railway.app/api/:path*');
  assert.equal(config.rewrites.at(-1).destination,'/index.html');
  assert.ok(config.headers.find(h=>h.source==='/api/:path*').headers.every(h=>h.value.includes('no-store')));
  assert.ok(config.buildCommand.includes("VITE_API_URL=''")&&config.buildCommand.includes('VITE_REGISTRATION_ENABLED=false'));
  assert.ok(!JSON.stringify(config).includes('ServiceKey'));
});
test('private Codespaces routing injects only a server-side token and preserves SPA and security headers',()=>{
  const config=createCodespacesVercelConfig('https://synthetic-machine-8080.app.github.dev');
  assert.equal(config.rewrites,undefined);
  assert.equal(config.headers,undefined);
  assert.equal(config.routes[0].middlewarePath,'middleware');
  assert.equal(config.routes[0].continue,true);
  const proxy=config.routes.find(route=>route.transforms);
  assert.equal(proxy.dest,'https://synthetic-machine-8080.app.github.dev/$1');
  assert.equal(proxy.transforms[0].target.key,'X-Github-Token');
  assert.deepEqual(proxy.transforms[0].env,['PROGRESS_CODESPACES_TOKEN']);
  assert.equal(proxy.headers['x-vercel-enable-rewrite-caching'],'0');
  assert.ok(config.routes.some(route=>route.headers?.['Content-Security-Policy']));
  assert.equal(config.routes.at(-2).handle,'filesystem');
  for(const origin of ['http://synthetic-machine-8080.app.github.dev','https://synthetic-machine-3000.app.github.dev','https://synthetic-machine-8080.app.github.dev.evil.test','https://user:secret@synthetic-machine-8080.app.github.dev','https://synthetic-machine-8080.app.github.dev/?token=secret'])
    assert.throws(()=>createCodespacesVercelConfig(origin));
});
test('rejects credential-bearing, insecure or unintended proxy destinations',()=>{
  for(const url of ['http://synthetic.up.railway.app','https://user:secret@synthetic.up.railway.app','https://synthetic.up.railway.app/other','https://synthetic.up.railway.app?token=x','https://unrelated.example'])
    assert.throws(()=>createVercelConfig(url));
});
