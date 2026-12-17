// MyMemo sync helper (Cloudflare Worker). It only swaps Google sign-in codes and refresh tokens for access tokens,
// adding the OAuth client secret, which must not live in the public page. It never sees memos and stores nothing.
//   POST /token   {code, code_verifier, redirect_uri}  -> Google's token answer (access + refresh token)
//   POST /refresh {refresh_token}                       -> Google's token answer (new access token)
//   GET  /app-return?code&state                         -> a page that hands the answer to the Android / Windows app
//        (mymemo://signin?...). It does not swap the code: the app does, with its own PKCE verifier.
const APP_RETURN = 'https://mymemo-sync-helper.mahirogoto.workers.dev/app-return';
// the web app, the local test server, the Android app (Capacitor) and the Windows app (Tauri)
const ORIGINS = ['https://mahirogoto.github.io', 'http://localhost:8766', 'https://localhost', 'http://tauri.localhost'];
const REDIRECTS = ['https://mahirogoto.github.io/MyMemoApp/', 'http://localhost:8766/', APP_RETURN];

const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function appReturn(url) {
  const out = new URLSearchParams();
  for (const k of ['code', 'state', 'error']) if (url.searchParams.has(k)) out.set(k, url.searchParams.get(k));
  const link = esc('mymemo://signin?' + out.toString().replace(/\+/g, '%20'));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MyMemo</title><style>body{font:17px system-ui,sans-serif;background:#eef5ef;color:#1f2a22;display:grid;place-items:center;min-height:90vh;margin:0;text-align:center}
a{display:inline-block;margin-top:14px;padding:14px 26px;border-radius:14px;background:#3f7a52;color:#fff;text-decoration:none;font-weight:700}</style></head>
<body><div><p>Signed in. Going back to MyMemo…</p><a id="go" href="${link}">Back to MyMemo</a></div>
<script>location.replace(document.getElementById('go').href)</script></body></html>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}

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
    const url = new URL(request.url), { pathname } = url;
    if (pathname === '/app-return' && request.method === 'GET') return appReturn(url);   // a browser page, not a CORS call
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
