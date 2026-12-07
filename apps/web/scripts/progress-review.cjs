const {chromium}=require('playwright');const fs=require('fs');
const output=require('path').resolve(__dirname,'../../../output/progress-integration');fs.mkdirSync(output,{recursive:true});
const now='2026-12-07T12:00:00Z', jid='11111111-1111-1111-1111-111111111111';
const job={id:jid,company:'Estudio Sintético',title:'Backend Developer · Junior',description:'Synthetic Python API role. '.repeat(10),sourceUrl:'https://example.com/careers',descriptionVersion:1,status:'Confirmed',analysisJobId:null,createdAt:now,updatedAt:now,confirmedRequirementSetVersion:1};
const match={id:'match-1',jobId:jid,requirementSetId:'set-1',scoringVersion:'matching-v1',createdAt:now,result:{overallScore:57.51,classification:'Weak',status:'CoverageWarning',overallConfidence:.75,confidenceBand:'Medium',evaluationCoverage:1,requiredCoverage:1,components:[],requirements:[],gaps:[],behavioralAssessment:[],safeguards:[]}};
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[],calls=[];let logged=false;page.on('pageerror',e=>errors.push(e.message));await page.route('**/api/v1/**',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;calls.push({path:p,method:req.method()});let data={},status=200;
if(p.endsWith('/auth/me')){data=logged?{id:'demo-A',email:'demo@example.invalid'}:{title:'Unauthorized'};status=logged?200:401}
else if(p.endsWith('/auth/csrf'))data={token:'synthetic-csrf'};
else if(p.endsWith('/auth/login')){logged=true;data={id:'demo-A',email:'demo@example.invalid'}}
else if(p.endsWith('/auth/logout')){logged=false;status=204}
else if(p.endsWith('/profile'))data={id:'profile-A',firstName:'Alex',lastName:'Demo',headline:'CSE Graduate',location:'Example',workAuthorization:null,educationSummary:'Synthetic',createdAt:now,updatedAt:now};
else if(p.endsWith('/home'))data={profile:{firstName:'Alex',headline:'CSE Graduate'},profileComplete:true,nextAction:'AddJob'};
else if(p.includes('/profile/history/matches'))data={items:[{id:'match-1',jobId:jid,jobTitle:job.title,company:job.company,createdAt:now,scoringVersion:'matching-v1',status:'CoverageWarning',score:57.51,coverage:1}],nextCursor:null};
else if(p.includes('/profile/history/evaluations'))data={items:[],nextCursor:null};
else if(p.endsWith('/github/status'))data={connected:true,login:'demo-A',targetLogin:'demo-A',status:'Active',connectedAt:now};
else if(p.endsWith('/github/repositories'))data=[{id:'repo-A',gitHubId:101,fullName:'demo-A/api-lab',private:true,defaultBranch:'main',htmlUrl:'https://example.com/repo',includedForAnalysis:true,scanStatus:'Completed',analysisJobId:null,lastRevisionSha:'abcdef123',lastScanAt:now,coverageJson:'{}'}];
else if(p.endsWith('/github/evidence'))data=[];
else if(p.endsWith('/resumes/'))data=[];
else if(p.endsWith('/jobs/'))data=[job];
else if(p.endsWith('/requirements'))data={jobId:jid,descriptionVersion:1,revision:1,machine:{source:{blocks:[],warnings:[]},draft:{requirements:[]}},draft:{requirements:[]},outdated:false,confirmedAt:now};
else if(p.endsWith('/matches/latest')||p.endsWith('/matches/match-1'))data=match;
else if(p.endsWith('/matches/'))data=[];
else if(p.endsWith('/tracking'))data={jobId:jid,stage:'Saved',notes:null,nextActionAt:null,updatedAt:now};
else if(p.endsWith('/recommendations')||p.endsWith('/score-history')||p.endsWith('/skills'))data=[];
else if(p.includes('/repositories/selection'))status=204;
else {status=404;data={title:'Not found'}}
await route.fulfill({status,contentType:'application/json',body:status===204?undefined:JSON.stringify(data)})});
await page.goto('http://127.0.0.1:4198/');await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(500);await page.screenshot({path:output+'/landing.png',fullPage:true,animations:'disabled'});let before=await page.locator('.journey').getAttribute('data-progress');await page.evaluate(()=>scrollTo(0,600));await page.waitForTimeout(100);let after=await page.locator('.journey').getAttribute('data-progress');if(Number(after)<=Number(before))throw Error('Scroll route did not advance');
await page.goto('http://127.0.0.1:4198/login');await page.locator('input[name=email]').fill('demo@example.invalid');await page.locator('input[name=password]').fill('Synthetic-only-123!');await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL('**/home');await page.getByRole('heading',{name:'Oportunidades guardadas'}).waitFor();await page.screenshot({path:output+'/home.png',fullPage:true,animations:'disabled'});
const paths=['/home','/jobs','/jobs?job='+jid,'/jobs?new=1','/sources','/onboarding/profile','/onboarding/github','/onboarding/resume','/history','/settings','/privacy','/signup','/forgot-password','/reset-password','/verify-email'];const overflow=[];
for(const width of [1440,390]){await page.setViewportSize({width,height:950});for(const path of paths){await page.goto('http://127.0.0.1:4198'+path);await page.waitForTimeout(200);if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))overflow.push(width+':'+path)}await page.goto('http://127.0.0.1:4198/jobs?job='+jid);await page.waitForTimeout(200);await page.screenshot({path:output+'/match-'+width+'.png',fullPage:true,animations:'disabled'})}
await page.goto('http://127.0.0.1:4198/history');await page.getByRole('link',{name:/Ver detalle/}).click();await page.waitForURL('**match=match-1');await page.waitForTimeout(200);if(!calls.some(x=>x.path.endsWith('/matches/match-1')))throw Error('Immutable history was not fetched');
await page.goto('http://127.0.0.1:4198/onboarding/github');await page.getByRole('button',{name:'Quitar demo-A/api-lab'}).click();await page.waitForTimeout(100);if(!calls.some(x=>x.path.endsWith('/repositories/selection')&&x.method==='PUT'))throw Error('Repository selection not saved');
job.sourceUrl='javascript:alert(1)';await page.goto('http://127.0.0.1:4198/jobs?job='+jid);await page.waitForTimeout(500);if(await page.getByRole('link',{name:'Abrir oferta del empleador'}).count())throw Error('Unsafe URL rendered');job.sourceUrl='https://example.com/careers';
await page.goto('http://127.0.0.1:4198/settings');await page.getByRole('checkbox',{name:'Movimiento de las ilustraciones'}).uncheck();await page.reload();if(await page.getByRole('checkbox',{name:'Movimiento de las ilustraciones'}).isChecked())throw Error('Motion preference lost');
await page.emulateMedia({reducedMotion:'reduce'});await page.goto('http://127.0.0.1:4198/');let animation=await page.locator('.float.one').evaluate(x=>getComputedStyle(x).animationName);if(animation!=='none')throw Error('Reduced motion ignored');
const report={scope:'Frontend + synthetic API interception only; no backend/staging assertions',screens:paths.length+1,widths:[1440,390],errors,overflow,scrollProgress:{before,after},reducedMotion:animation,immutableHistory:true,repositorySelection:true,login:true,unsafeSourceUrlBlocked:true,motionPreferencePersists:true};fs.writeFileSync(output+'/review.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));await browser.close();if(errors.length||overflow.length)process.exit(1)
})().catch(e=>{console.error(e.stack);process.exit(1)});
