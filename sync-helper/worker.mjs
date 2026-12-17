// MyMemo sync helper (Cloudflare Worker). It only swaps Google sign-in codes and refresh tokens for access tokens,
// adding the OAuth client secret, which must not live in the public page. It never sees memos and stores nothing.
//   POST /token   {code, code_verifier, redirect_uri}  -> Google's token answer (access + refresh token)
//   POST /refresh {refresh_token}                       -> Google's token answer (new access token)
const ORIGINS = ['https://mahirogoto.github.io', 'http://localhost:8766'];
const REDIRECTS = ['https://mahirogoto.github.io/MyMemoApp/', 'http://localhost:8766/'];

const cors = origin => ({
  'access-control-allow-origin': origin,
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
  vary: 'origin',
});
const json = (status, body, origin) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors(origin) } });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const { pathname } = new URL(request.url);
    if (!['/token', '/refresh'].includes(pathname)) return new Response('Not found', { status: 404 });
    if (!ORIGINS.includes(origin)) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'POST') return new Response('Not found', { status: 404 });

    let body;
    try { body = await request.json(); } catch { return json(400, { error: 'bad_request' }, origin); }
    const form = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET });
    if (pathname === '/token') {
      if (!body.code || !body.code_verifier || !REDIRECTS.includes(body.redirect_uri)) return json(400, { error: 'bad_request' }, origin);
      form.set('grant_type', 'authorization_code');
      form.set('code', body.code);
      form.set('code_verifier', body.code_verifier);
      form.set('redirect_uri', body.redirect_uri);
    } else {
      if (!body.refresh_token) return json(400, { error: 'bad_request' }, origin);
      form.set('grant_type', 'refresh_token');
      form.set('refresh_token', body.refresh_token);
    }
    const g = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString(),
    });
    let answer;
    try { answer = await g.json(); } catch { answer = { error: 'google_unavailable' }; }
    return json(g.status, answer, origin);
  },
};
