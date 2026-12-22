import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function createVercelConfig(origin) {
  const url=new URL(origin);
  if(url.protocol!=='https:'||!url.hostname.endsWith('.up.railway.app')||url.pathname!=='/'||url.search||url.hash||url.username||url.password||url.port)
    throw new Error('Use only the assigned HTTPS Railway staging origin, without credentials or paths.');
  return JSON.parse(fs.readFileSync(path.join(root,'infra/portable/vercel.template.json'),'utf8').replaceAll('__API_ORIGIN__',url.origin));
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if(!args.includes('--api-origin')) throw new Error('Supply --api-origin https://<staging-api>.up.railway.app');
  const config=JSON.stringify(createVercelConfig(args[args.indexOf('--api-origin')+1]),null,2)+'\n';
  const target=path.join(root,'apps/web/vercel.json');
  if(fs.existsSync(target)&&fs.readFileSync(target,'utf8')!==config) throw new Error('Existing Vercel configuration differs. Review it before replacing it.');
  fs.writeFileSync(target,config);
  console.log('Prepared apps/web/vercel.json. No deployment, account creation or purchase performed. Vercel project root: apps/web.');
}
