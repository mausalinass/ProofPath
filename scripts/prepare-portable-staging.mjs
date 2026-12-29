import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
/** Return the Vercel configuration for a validated Railway staging origin. */
export function createVercelConfig(origin) {
  const url=new URL(origin);
  if(url.protocol!=='https:'||!url.hostname.endsWith('.up.railway.app')||url.pathname!=='/'||url.search||url.hash||url.username||url.password||url.port)
    throw new Error('Use only the assigned HTTPS Railway staging origin, without credentials or paths.');
  return JSON.parse(fs.readFileSync(path.join(root,'infra/portable/vercel.template.json'),'utf8').replaceAll('__API_ORIGIN__',url.origin));
}
// Private Codespaces staging only. The token is a server-side Vercel variable,
// never a literal in this file or a VITE_* variable. Keep port visibility private.
export function createCodespacesVercelConfig(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || !/^[a-z0-9]+(?:-[a-z0-9]+)*-8080\.app\.github\.dev$/.test(url.hostname) ||
      url.pathname !== '/' || url.search || url.hash || url.username || url.password || url.port)
    throw new Error('Use the assigned HTTPS Codespaces staging port 8080 origin without credentials or paths.');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'infra/portable/vercel.template.json'), 'utf8'));
  delete config.rewrites;
  const headerRoutes = config.headers.map(rule => ({
    src: rule.source.replace(':path*', '(.*)'),
    headers: Object.fromEntries(rule.headers.map(header => [header.key, header.value])),
    continue: true,
  }));
  delete config.headers;
  config.proxy = { entrypoint: 'middleware.ts', matcher: ['/api/:path*', '/health/:path*', '/health'] };
  config.routes = [
    { src: '/(api/.*|health(?:/.*)?)', middlewarePath: 'middleware', continue: true },
    ...headerRoutes,
    {
      src: '/(api/.*|health(?:/.*)?)', dest: url.origin + '/$1',
      headers: { 'Cache-Control': 'private, no-store', 'Vercel-CDN-Cache-Control': 'no-store', 'x-vercel-enable-rewrite-caching': '0' },
      transforms: [{ type: 'request.headers', op: 'set', target: { key: 'X-Github-Token' }, args: '$PROGRESS_CODESPACES_TOKEN', env: ['PROGRESS_CODESPACES_TOKEN'] }],
    },
    { handle: 'filesystem' },
    { src: '/((?!assets/|fonts/).*)', dest: '/index.html' },
  ];
  return config;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if(!args.includes('--api-origin')) throw new Error('Supply --api-origin https://<staging-api>.up.railway.app');
  const makeConfig = args.includes('--codespaces') ? createCodespacesVercelConfig : createVercelConfig;
  const config=JSON.stringify(makeConfig(args[args.indexOf('--api-origin')+1]),null,2)+'\n';
  const target=path.join(root,'apps/web/vercel.json');
  if(fs.existsSync(target)&&fs.readFileSync(target,'utf8')!==config) throw new Error('Existing Vercel configuration differs. Review it before replacing it.');
  fs.writeFileSync(target,config);
  console.log('Prepared apps/web/vercel.json. No deployment, account creation or purchase performed. Vercel project root: apps/web.');
}
