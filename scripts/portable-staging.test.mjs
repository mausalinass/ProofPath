import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVercelConfig } from './prepare-portable-staging.mjs';

test('same-origin API and health routes precede the SPA fallback, without caching or client credentials',()=>{
  const config=createVercelConfig('https://synthetic.up.railway.app');
  assert.equal(config.rewrites[0].source,'/api/:path*');
  assert.equal(config.rewrites[0].destination,'https://synthetic.up.railway.app/api/:path*');
  assert.equal(config.rewrites.at(-1).destination,'/index.html');
  assert.ok(config.headers.find(h=>h.source==='/api/:path*').headers.every(h=>h.value.includes('no-store')));
  assert.ok(config.buildCommand.includes("VITE_API_URL=''")&&config.buildCommand.includes('VITE_REGISTRATION_ENABLED=false'));
  assert.ok(!JSON.stringify(config).includes('ServiceKey'));
});
test('rejects credential-bearing, insecure or unintended proxy destinations',()=>{
  for(const url of ['http://synthetic.up.railway.app','https://user:secret@synthetic.up.railway.app','https://synthetic.up.railway.app/other','https://synthetic.up.railway.app?token=x','https://unrelated.example'])
    assert.throws(()=>createVercelConfig(url));
});
