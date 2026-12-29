import { next } from '@vercel/functions';
import { stagingRequestHeaders } from './staging-proxy.mjs';

export const config = { runtime: 'nodejs' };

/** Forwards requests to staging with its server-side credential; answers 503 when it is not configured. */
export default function middleware(request: Request) {
  try {
    const headers = stagingRequestHeaders(request.headers, process.env.PROGRESS_CODESPACES_TOKEN);
    // Request overrides stay server-side. Never put these in response headers.
    // Do not read/buffer the body: PDF/DOCX uploads retain their existing limit.
    return next({ request: { headers } });
  } catch {
    return new Response(JSON.stringify({ code: 'STAGING_PROXY_UNAVAILABLE' }), {
      status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  }
}
