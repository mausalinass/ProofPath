import fs from 'node:fs';
import path from 'node:path';
import {request} from '../apps/web/node_modules/@playwright/test/index.mjs';
const origin='https://progress-staging.vercel.app';
const folder=process.env.PROGRESS_QA_DIR;
const [mode,label]=process.argv.slice(2);
if(!folder||!['A','B'].includes(label)||!['begin','callback'].includes(mode)||!process.env.PROGRESS_VERCEL_BYPASS)throw new Error('Private synthetic staging configuration required');
const stateFile=path.join(folder,'oauth-'+label+'-session.json');
const attemptFile=path.join(folder,'oauth-'+label+'-attempt.json');
const headers={'x-vercel-protection-bypass':process.env.PROGRESS_VERCEL_BYPASS,Origin:origin,Accept:'application/json'};
const client=await request.newContext({extraHTTPHeaders:headers,...(mode==='callback'?{storageState:stateFile}:{})});
try{
 if(mode==='begin'){
  let c=await client.get(origin+'/api/v1/auth/csrf');let csrf=(await c.json()).token;
  const login=await client.post(origin+'/api/v1/auth/login',{headers:{'X-CSRF-TOKEN':csrf},data:{email:`progress-test-${label.toLowerCase()}@example.test`,password:process.env[`PROGRESS_TEST_${label}_PASSWORD`]}});
  if(login.status()!==200)throw new Error('Synthetic login failed');
  c=await client.get(origin+'/api/v1/auth/csrf');csrf=(await c.json()).token;
  const r=await client.post(origin+'/api/v1/github/connect',{headers:{'X-CSRF-TOKEN':csrf}});if(r.status()!==200)throw new Error('OAuth initialization failed');
  const url=new URL((await r.json()).url);
  if(url.origin!=='https://github.com'||url.pathname!=='/login/oauth/authorize'||url.searchParams.get('redirect_uri')!==origin+'/api/v1/github/callback')throw new Error('Unexpected authorization destination');
  await client.storageState({path:stateFile});fs.writeFileSync(attemptFile,JSON.stringify({state:url.searchParams.get('state')}));
  console.log('OAUTH_START_URL',url.href);
 }else{
  const callback=new URL(process.env.PROGRESS_OAUTH_CALLBACK??'');
  const attempt=JSON.parse(fs.readFileSync(attemptFile));
  if(callback.origin!==origin||callback.pathname!=='/api/v1/github/callback'||callback.searchParams.get('state')!==attempt.state||!callback.searchParams.get('code'))throw new Error('Callback validation failed');
  const r=await client.get(callback.href,{maxRedirects:0});let b;try{b=await r.json()}catch{}
  const good=r.status()===302&&r.headers().location===origin+'/onboarding/github?github=connected';
  const denied=r.status()===409&&b?.code==='GITHUB_INSTALLATION_ALREADY_LINKED';
  console.log('OAUTH_CALLBACK',label,r.status(),good?'CONNECTED':b?.code??'unexpected');
  if(!good&&!denied)process.exitCode=1;
  const replay=await client.get(callback.href,{maxRedirects:0});let rb;try{rb=await replay.json()}catch{}
  console.log('OAUTH_REPLAY_REJECTED',replay.status()===400&&rb?.code==='GITHUB_STATE_REPLAYED');
  const status=await client.get(origin+'/api/v1/github/status');const s=await status.json();
  console.log('GITHUB_STATUS',label,status.status(),s.connected,'IDENTITY',s.login??s.accountLogin??'not-shown');
  fs.writeFileSync(path.join(folder,'oauth-'+label+'-result.json'),JSON.stringify({label,status:r.status(),connected:good,foreignRejected:denied,replayRejected:replay.status()===400&&rb?.code==='GITHUB_STATE_REPLAYED',checkedAt:new Date().toISOString()}));
 }
}catch(e){console.log('OAUTH_ABORTED',e.name,'No credentials or provider responses printed');process.exitCode=2;}
finally{await client.dispose();}
