import fs from 'node:fs';
import path from 'node:path';
import { request } from '../apps/web/node_modules/@playwright/test/index.mjs';

// Explicitly scoped acceptance runner. Credentials come only from the operator's
// private environment; no response bodies, cookies or tokens are reported.
const origin='https://progress-staging.vercel.app';
const folder=process.env.PROGRESS_QA_DIR;
if(!folder || !process.env.PROGRESS_VERCEL_BYPASS || !process.env.PROGRESS_TEST_A_PASSWORD || !process.env.PROGRESS_TEST_B_PASSWORD)
  throw new Error('Private staging QA configuration is required.');
const reportFile=path.join(folder,'vercel-acceptance.json');
const report=fs.existsSync(reportFile)?JSON.parse(fs.readFileSync(reportFile)):{resources:{},checks:[]};
report.checks=[];
/** Record, print and save one pass or fail result. */
function check(name,ok){report.checks.push({name,passed:!!ok});console.log(ok?'PASS':'FAIL',name);fs.writeFileSync(reportFile,JSON.stringify(report,null,2));}
class Session {
  /** Start an empty session for the given label. */
  constructor(label){this.label=label;this.cookies=new Map();this.csrf=null;}
  /** Send a staging request with this session's cookies and return the response. */
  async request(method,p,data,{csrf=true,originHeader=origin}={}){
    const headers={'x-vercel-protection-bypass':process.env.PROGRESS_VERCEL_BYPASS,Origin:originHeader,'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',Accept:'application/json'};
    if(csrf&&this.csrf)headers['X-CSRF-TOKEN']=this.csrf;
    if(data!==undefined&&!(data instanceof FormData)){headers['Content-Type']='application/json';data=JSON.stringify(data);}
    if(data instanceof FormData){const encoded=new Response(data);headers['Content-Type']=encoded.headers.get('content-type');data=Buffer.from(await encoded.arrayBuffer());}
    this.client??=await request.newContext();
    const response=await this.client.fetch(origin+p,{method,headers,data,failOnStatusCode:false,maxRedirects:0,timeout:60000});
    const responseHeaders=response.headers();
    const r={status:response.status(),headers:{get:name=>responseHeaders[name.toLowerCase()]??null}};
    const cookies=response.headersArray().filter(x=>x.name.toLowerCase()==='set-cookie').map(x=>x.value);
    for(const c of cookies){
      const [pair,...attrs]=c.split(';');const eq=pair.indexOf('=');
      const domain=attrs.find(x=>/^\s*domain=/i.test(x))?.split('=')[1]?.trim().replace(/^\./,'').toLowerCase();
      // Match browser cookie domain validation. The Codespaces relay can emit
      // its own domain's cookies; accepting them at the Vercel origin corrupts
      // the manual test jar and is not representative of browser behavior.
      const hostname=new URL(origin).hostname;
      if(domain&&hostname!==domain&&!hostname.endsWith('.'+domain))continue;
      if(attrs.some(x=>/^\s*max-age=0\s*$/i.test(x)))this.cookies.delete(pair.slice(0,eq));
      else this.cookies.set(pair.slice(0,eq),pair.slice(eq+1));
    }
    const raw=await response.body();let body;try{body=JSON.parse(raw.toString());}catch{}
    if(p==='/api/v1/auth/csrf')console.log('CSRF_METADATA',this.label,r.status,r.headers.get('x-vercel-cache'),r.headers.get('cache-control'),'setCookies',cookies.map(x=>x.split('=')[0]).join(','));
    if(r.status===400&&body?.code==='CSRF_INVALID')console.log('CSRF_FAILURE_METADATA',this.label,r.headers.get('x-vercel-cache'),r.headers.get('cache-control'),'cookieNames',[...this.cookies.keys()].join(','));
    if(![200,201,202,204,400,401,403,404,409].includes(r.status))console.log('HTTP_DIAGNOSTIC',this.label,method,p,r.status,body?.code??'none');
    return {status:r.status,headers:r.headers,body,raw,cookies};
  }
  /** Fetch and store the CSRF token. */
  async token(){const r=await this.request('GET','/api/v1/auth/csrf');if(r.status!==200||!r.body?.token)throw new Error('CSRF bootstrap failed');this.csrf=r.body.token;return r;}
  /** Log in as the synthetic user and check cookie protection. */
  async login(){const c=await this.token();check(this.label+' CSRF cookie secure',c.cookies.some(x=>/__Host-/.test(x)&&/secure/i.test(x)&&/httponly/i.test(x)&&/samesite=lax/i.test(x)));const r=await this.request('POST','/api/v1/auth/login',{email:`progress-test-${this.label.toLowerCase()}@example.test`,password:process.env[`PROGRESS_TEST_${this.label}_PASSWORD`]});check(this.label+' login',r.status===200);if(r.status!==200){console.log('LOGIN_STATUS',this.label,r.status,r.body?.code??'none');throw new Error('Synthetic staging login failed');}await this.token();}
  /** Upload a file as a resume. */
  async upload(name,bytes,type){const form=new FormData();form.append('file',new Blob([bytes],{type}),name);return this.request('POST','/api/v1/resumes/',form);}
}
const phase=process.argv[2]||'prepare';
const sessions={A:new Session('A'),B:new Session('B')};
try{
  const anonymous=new Session('anonymous');
  check('backend readiness through private Vercel proxy',(await anonymous.request('GET','/health/ready')).body?.status==='healthy');
  for(const p of ['/api/v1/profile','/api/v1/resumes/','/api/v1/profile/history/matches']){const r=await anonymous.request('GET',p);check('anonymous denied '+p,r.status===401&&r.headers.get('cache-control')?.includes('no-store'));}
  for(const s of Object.values(sessions))await s.login();
  for(const [label,s] of Object.entries(sessions)){
    const other=sessions[label==='A'?'B':'A'];
    const item=report.resources[label]??={resumes:[]};
    for(const p of ['/api/v1/profile','/api/v1/github/status','/api/v1/github/repositories','/api/v1/github/evidence','/api/v1/profile/history/evaluations','/api/v1/profile/history/matches','/api/v1/jobs/','/api/v1/resumes/']){
      const r=await s.request('GET',p);check(label+' protected read '+p,r.status===200&&r.headers.get('cache-control')?.includes('no-store'));
      if(p==='/api/v1/profile')check(label+' profile identity correct',r.body?.firstName==='Synthetic '+label);
      if(p==='/api/v1/github/status')item.githubConnected=r.body?.connected??r.body?.isConnected;
      if(p==='/api/v1/github/repositories')item.repositories=r.body;
    }
    const profile=(await s.request('GET','/api/v1/profile')).body;
    const safe=Object.fromEntries(['firstName','lastName','headline','location','workAuthorization','educationSummary'].map(k=>[k,profile[k]??null]));
    const missingCsrf=await s.request('PUT','/api/v1/profile',safe,{csrf:false});check(label+' CSRF enforced',missingCsrf.status===400&&missingCsrf.body?.code==='CSRF_INVALID');
    const assignment=await s.request('PUT','/api/v1/profile',{...safe,userId:'foreign-synthetic-user'});check(label+' mass assignment rejected',assignment.status===400&&assignment.body?.code!=='CSRF_INVALID');
    if(phase==='prepare'){
      if(!item.job){const r=await s.request('POST','/api/v1/jobs/',{company:'Synthetic Vercel QA '+label,title:'Synthetic Python role '+label,description:'Synthetic staging position. Required: Python, SQL and unit testing. Build Python backend services, write SQL queries and maintain automated unit tests. No professional experience is required.',sourceUrl:null,descriptionVersion:null});check(label+' job accepted',r.status===202);if(r.status===202){item.job=r.body.job.id;item.jobAnalysis=r.body.analysisJobId;}}
      for(const [kind,mime] of [['pdf','application/pdf'],['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document']]){
        if(!item.resumes.some(x=>x.kind===kind)){const r=await s.upload(`synthetic-${label}.${kind}`,fs.readFileSync(path.join(folder,`synthetic-${label}.${kind}`)),mime);check(label+' valid '+kind+' accepted',r.status===202);if(r.status!==202)console.log('UPLOAD_STATUS',label,kind,r.status,r.body?.code??'none');if(r.status===202)item.resumes.push({...r.body,kind});}
        const bad=await s.upload('invalid.'+kind,Buffer.from('not a valid document'),mime);check(label+' invalid '+kind+' rejected',bad.status===400&&bad.body?.code!=='CSRF_INVALID');
      }
    }
    if(item.job){const own=await s.request('GET','/api/v1/jobs/'+item.job);const foreign=await other.request('GET','/api/v1/jobs/'+item.job);check(label+' own job available',own.status===200);check(label+' foreign job denied',foreign.status===404);if(own.status!==200||foreign.status!==404)console.log('JOB_OWNERSHIP_STATUS',label,'own',own.status,'foreign',foreign.status);check(label+' foreign evaluation denied',(await other.request('GET','/api/v1/analysis-jobs/'+item.jobAnalysis)).status===404);}
    for(const r of item.resumes){
      const bytes=fs.readFileSync(path.join(folder,`synthetic-${label}.${r.kind}`));const own=await s.request('GET',`/api/v1/resumes/${r.id}/download`);check(label+' '+r.kind+' private download',own.status===200&&own.raw.equals(bytes));
      for(const suffix of ['', '/download','/extraction'])check(label+' '+r.kind+suffix+' foreign denied',(await other.request('GET',`/api/v1/resumes/${r.id}${suffix}`)).status===404);
      check(label+' '+r.kind+' foreign analysis denied',(await other.request('GET','/api/v1/analysis-jobs/'+r.analysisJobId)).status===404);
    }
    if(phase==='review'){
      let complete=true;for(const id of [item.jobAnalysis,...item.resumes.map(x=>x.analysisJobId)]){const r=await s.request('GET','/api/v1/analysis-jobs/'+id);const ok=r.status===200&&['Completed','PartiallyCompleted'].includes(r.body?.state);check(label+' Worker analysis completed',ok);console.log('STATE',label,r.body?.state,r.body?.errorCode??'none');complete&&=ok;}
      if(complete){
        for(const r of item.resumes){const p=`/api/v1/resumes/${r.id}`;const review=await s.request('GET',p+'/extraction');check(label+' '+r.kind+' extraction grounded',review.status===200&&review.body?.machine?.source?.blocks?.length>0);if(!review.body?.confirmedAt)check(label+' '+r.kind+' confirmed',(await s.request('POST',p+'/confirm',{revision:review.body.revision})).status===204);}
        const p='/api/v1/jobs/'+item.job;const review=await s.request('GET',p+'/requirements');check(label+' requirements extracted',review.status===200&&review.body?.draft?.requirements?.length>0);if(!review.body?.confirmedAt)check(label+' requirements confirmed',(await s.request('POST',p+'/confirm',{revision:review.body.revision})).status===204);
        if(!item.match){const r=await s.request('POST',p+'/matches/');check(label+' match created',r.status===201);if(r.status===201)item.match=r.body.id;}
        if(item.match)check(label+' foreign match denied',(await other.request('GET',p+'/matches/'+item.match)).status===404);
      }
    }
    fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
  }
  if(phase==='review')for(const [label,s] of Object.entries(sessions)){
    const own=report.resources[label],foreign=report.resources[label==='A'?'B':'A'];
    const evals=await s.request('GET','/api/v1/profile/history/evaluations?limit=100');const ids=new Set(evals.body?.items?.map(x=>x.id));
    check(label+' evaluation history ownership',[own.jobAnalysis,...own.resumes.map(x=>x.analysisJobId)].every(x=>ids.has(x))&&[foreign.jobAnalysis,...foreign.resumes.map(x=>x.analysisJobId)].every(x=>!ids.has(x)));
    const matches=await s.request('GET','/api/v1/profile/history/matches?limit=100');check(label+' match history ownership',matches.body?.items?.some(x=>x.id===own.match)&&!matches.body?.items?.some(x=>x.id===foreign.match));
  }
  console.log('SUMMARY',phase,report.checks.filter(x=>x.passed).length,'/',report.checks.length);
  report.phase=phase;report.checkedAt=new Date().toISOString();report.phases??={};report.phases[phase]={checkedAt:report.checkedAt,checks:[...report.checks]};fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
  process.exitCode=report.checks.every(x=>x.passed)?0:1;
}catch(e){console.log('QA_ABORTED',e.name,'No credentials or response bodies printed.');console.log((e.stack??'').split('\n').filter(x=>/^\s+at /.test(x)).slice(0,3).join('\n'));process.exitCode=2;}
finally{for(const s of Object.values(sessions))await s.client?.dispose();}
