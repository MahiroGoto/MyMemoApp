# MyMemo sync helper (Cloudflare Worker)

Swaps Google sign-in codes / refresh tokens for access tokens so the web app can stay signed in to Google Drive
without asking again. It adds the OAuth **client secret**, which can't live in the public page.
It never sees memos (those go straight from the page to Google Drive) and stores nothing.

- `POST /token` `{code, code_verifier, redirect_uri}` and `POST /refresh` `{refresh_token}`; anything else → 404.
- Only `https://mahirogoto.github.io` and `http://localhost:8766` may call it (others → 403).
- Tests: `node --test tests/` in the repo root (`tests/worker.test.js`).

## Deploy (free Cloudflare account)

```powershell
cd sync-helper
npx wrangler login                              # once, opens the browser
npx wrangler secret put GOOGLE_CLIENT_SECRET    # paste the Google client secret (you type it, it never goes in git)
npx wrangler deploy                             # prints the https://mymemo-sync-helper.<you>.workers.dev URL
```

`GOOGLE_CLIENT_ID` in `wrangler.toml` must match `GOOGLE_CLIENT_ID` in `src/index.html`; the Worker URL goes in `SYNC_HELPER` there.
