import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stagingRequestHeaders} from '../apps/web/staging-proxy.mjs';

test('forwards only application cookies and overwrites spoofed internal headers',()=>{
  const result=stagingRequestHeaders(new Headers({cookie:'other=1; __Host-ProofPath=session; .Tunnels.Relay.WebForwarding.Cookies=relay; __Host-ProofPath-Csrf=csrf; __Host-ProofPathC1=chunk','x-progress-cookie':'spoof','x-progress-proxy-key':'spoof','x-csrf-token':'request-token'}),'synthetic-proxy-token-0123456789abcdef');
  assert.equal(result.get('cookie'),null);
  assert.equal(result.get('x-progress-cookie'),'__Host-ProofPath=session; __Host-ProofPath-Csrf=csrf; __Host-ProofPathC1=chunk');
  assert.equal(result.get('x-progress-proxy-key'),'synthetic-proxy-token-0123456789abcdef');
  assert.equal(result.get('x-csrf-token'),'request-token');
  assert.equal(result.get('x-tunnel-skip-antiphishing-page'),'true');
});
test('anonymous requests explicitly clear any tunneled application cookies',()=>{
  const result=stagingRequestHeaders(new Headers({'x-progress-cookie':'spoof'}),'synthetic-proxy-token-0123456789abcdef');
  assert.equal(result.get('x-progress-cookie'),'');
});
test('missing configuration and excessive cookie headers fail closed',()=>{
  assert.throws(()=>stagingRequestHeaders(new Headers(),''));
  assert.throws(()=>stagingRequestHeaders(new Headers({cookie:'__Host-ProofPath='+ 'a'.repeat(8200)}),'synthetic-proxy-token-0123456789abcdef'));
});
