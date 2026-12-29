// Only used by the private Vercel/Codespaces staging gateway.
export function stagingRequestHeaders(incoming, token) {
  if (!token || token.length < 32 || /[\r\n]/.test(token)) throw new Error('Staging proxy is not configured');
  const headers = new Headers(incoming);
  const cookies = (headers.get('cookie') ?? '').split(';').map(part => part.trim())
    .filter(part => /^__Host-ProofPath(?:-Csrf|C\d+)?=/.test(part)).join('; ');
  if (cookies.length > 8192) throw new Error('Staging cookie header is too large');
  headers.delete('cookie');
  headers.set('x-progress-cookie', cookies);
  headers.set('x-progress-proxy-key', token);
  // This is an authenticated server-to-server hop to the fixed staging origin,
  // not a browser navigating to a third-party development tunnel.
  headers.set('x-tunnel-skip-antiphishing-page', 'true');
  return headers;
}
