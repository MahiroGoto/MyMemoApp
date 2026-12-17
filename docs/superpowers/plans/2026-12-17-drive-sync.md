# Drive Sync (phase 1: web app) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memos sync between devices running the web app (iPad Safari, Edge/Chrome on the PC) through a `MyMemo sync` folder in the user's Google Drive.

**Architecture:** The page talks to the Drive REST API v3 directly with `fetch`. A Cloudflare Worker (`sync-helper/`) only swaps OAuth codes/refresh tokens for access tokens, holding the client secret. Sync decisions are pure functions in `src/sync-core.js` (Node-tested); the Drive client is `src/sync-drive.js`; both are inlined into the single page by `src/build.py`. The sync loop and UI live in `src/index.html` like the rest of the app.

**Tech Stack:** vanilla JS, IndexedDB, Google Drive API v3, Google OAuth 2.0 (code + PKCE), Cloudflare Workers (wrangler), Node test runner (`node --test`, conda env `node`).

**Spec:** `docs/superpowers/specs/2026-12-17-drive-sync-design.md`

## Global Constraints
- OAuth scope exactly `https://www.googleapis.com/auth/drive.file`; auth URL params `access_type=offline`, `prompt=consent`, `code_challenge_method=S256`.
- Redirect URIs: `https://mahirogoto.github.io/MyMemoApp/` and `http://localhost:8766/` (testing).
- Worker CORS origins exactly `https://mahirogoto.github.io` and `http://localhost:8766`.
- Drive folder name `MyMemo sync`; memo file name `<memoId>.json`; `appProperties`: folder `{mymemo:'folder'}`, memo `{memoId, deleted:'1'|'0'}`.
- Revision = Drive file `version` (string from the API, compare as string).
- Push 2 s after the last `persist`; poll every 15 s while visible; list margin `modifiedTime > lastPoll − 60 s`; error backoff 15 s → 60 s → 300 s.
- Conflict copy title: `<title> (conflict copy)` (`Untitled` when empty).
- Sync is off by default and hidden when `NATIVE`, `DESKTOP` (until phase 2) or `window.claude`.
- Memo content never goes to the Worker; the client secret never appears in the repo or the page.
- Every build: `python src/build.py`; Node: `C:\ProgramData\anaconda3\envs\node\node.exe`.

## Review Focus
- Refresh token revoked (user removed access in Google account) → state `auth` (orange dot), polling stops, no request loop, local memos untouched. Test in Task 5 step 1.
- Typing in a memo while a pull for it is in flight → never overwritten: the engine re-checks `isDirty` right before applying and takes the conflict path. Test in Task 1 (`pullAction` dirty) + Task 5 manual check 4.
- Two devices that already hold the same memos (from an earlier Backup → Restore) turn sync on → no duplicates or conflict copies for identical memos. Test in Task 1 (`resolveConflict` identical).
- A memo with several large pictures (≈5 MB JSON) uploads and downloads. Manual check in Task 7.
- Offline while editing → changes kept locally, pushed when back online, dot grey meanwhile. Manual check in Task 7.

---

### Task 1: Sync decisions (pure)

**Files:**
- Create: `src/sync-core.js`
- Test: `tests/sync-core.test.js`
- Create: `package.json` (`{"private":true,"scripts":{"test":"node --test tests/"}}`)

**Interfaces:**
- Produces (global `SyncCore` in the page; `module.exports` in Node — guard with `typeof module!=='undefined'`):
  - `isDirty(memo, st) -> boolean` — `!st || memo.updated > st.sentUpdated`
  - `pullAction(local, st, remote) -> 'skip'|'apply'|'delete'|'conflict'|'reupload'|'record-tombstone'`
    where `remote = {version, deleted}`; rules: `st && st.rev===remote.version` → skip; no local → deleted ? record-tombstone : apply;
    not dirty → deleted ? delete : apply; dirty → deleted ? reupload : conflict.
  - `pushAction(memo, st, remoteVersion) -> 'skip'|'upload'|'conflict'` — not dirty → skip; `remoteVersion==null` → upload;
    `st && remoteVersion===st.rev` → upload; else conflict.
  - `sameContent(a, b) -> boolean` — equal ignoring `updated` (stable JSON of the memo minus `updated`).
  - `resolveConflict(local, remote, newId, now) -> {keep, copy}` — identical → `{keep: remote, copy: null}`; else the one with
    larger `updated` keeps its id, the other gets `id=newId`, title `+ ' (conflict copy)'` (`Untitled` when empty), `updated=now`.
  - `tombstone(id, now) -> {id, deleted:true, updated:now}`

- [ ] **Step 1: Write the failing tests** — one `test()` per rule above, e.g.
```js
test('dirty local + remote tombstone -> reupload', () =>
  assert.equal(pullAction({id:'m1',updated:5},{rev:'3',sentUpdated:4},{version:'4',deleted:true}),'reupload'));
test('identical memos never make a conflict copy', () => {
  const a={id:'m1',title:'A',updated:1,layers:[]}, b={...a,updated:9};
  assert.deepEqual(resolveConflict(a,b,'m2',100),{keep:b,copy:null}) });
test('older side becomes the conflict copy', () => {
  const r=resolveConflict({id:'m1',title:'',updated:9,layers:[1]},{id:'m1',title:'',updated:5,layers:[2]},'m2',100);
  assert.equal(r.keep.updated,9); assert.equal(r.copy.id,'m2'); assert.equal(r.copy.title,'Untitled (conflict copy)') });
```
- [ ] **Step 2: Run** `node --test tests/` → FAIL (module not found).
- [ ] **Step 3: Implement** `src/sync-core.js`.
- [ ] **Step 4: Run** `node --test tests/` → all PASS.
- [ ] **Step 5: Commit** `git add package.json src/sync-core.js tests/ && git commit -m "sync: pure decision rules + tests"`

### Task 2: Build inlining, memo sanitiser, IDB v2

**Files:** Modify `src/build.py`, `src/index.html`; Create `src/sync-drive.js` (empty stub `const SyncDrive={};` for now).

**Interfaces:**
- Produces: placeholder `<!--SYNC-->` in `src/index.html` (just before the main `<script>`), replaced by build.py with
  `<script>` + `sync-core.js` + `sync-drive.js` + `</script>` in all three outputs (root `index.html`, `native/www`, `desktop/www`).
- `cleanMemo(m) -> memo|null` in index.html: the restore loop's validation, extracted unchanged; restore uses it.
- IndexedDB `greenmemo` version 2 with stores `memos` (keyPath id) and `sync` (keyPath id); `onupgradeneeded` creates only missing stores.
- `stGet(id) -> Promise<st|undefined>`, `stPut(st) -> Promise`, `stDel(id) -> Promise`, `stAll() -> Promise<st[]>`
  with `st = {id, fileId, rev, sentUpdated}`.
- Service worker: only handles same-origin requests and fonts (never Google API calls).
- The Claude artifact copy is now made from `desktop/www/index.html` (update the note in the repo `CLAUDE.md`).

- [ ] **Step 1:** Make the changes; `python src/build.py`; check `grep -c "SyncCore" index.html` ≥ 1 and the page syntax (`node --check` on the extracted scripts).
- [ ] **Step 2:** In the preview (`.claude/launch.json` entry `mymemo`): an existing memo DB (v1) opens, memos list, a Backup → Restore round trip still works, DevTools shows both stores.
- [ ] **Step 3: Commit** "sync: inline sync scripts, cleanMemo, IndexedDB v2".

### Task 3: Token helper (Cloudflare Worker)

**Files:** Create `sync-helper/worker.js`, `sync-helper/wrangler.toml` (name `mymemo-sync-helper`, var `GOOGLE_CLIENT_ID`), `sync-helper/README.md`, Test `tests/worker.test.js`.

**Interfaces:**
- `POST /token` body `{code, code_verifier, redirect_uri}` → Google `https://oauth2.googleapis.com/token` with
  `grant_type=authorization_code` + `client_id` (env) + `client_secret` (secret `GOOGLE_CLIENT_SECRET`); returns Google's JSON and status.
- `POST /refresh` body `{refresh_token}` → `grant_type=refresh_token`; same passthrough.
- `OPTIONS` → 204 with CORS headers for allowed origins; disallowed origin → 403; other paths/methods → 404.
- `redirect_uri` must be one of the two Global Constraints values, else 400.

- [ ] **Step 1: Failing tests** (stub `globalThis.fetch`, call `worker.fetch(new Request(...), env)`): allowed origin gets
  `Access-Control-Allow-Origin` echoed; `evil.example` → 403; `/token` forwards `client_secret` from env and never echoes it;
  bad `redirect_uri` → 400; `/refresh` forwards `grant_type=refresh_token`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** "sync: token helper worker + tests".

### Task 4: Accounts and deploy (the user does the marked steps)

- [ ] **Step 1 (user):** Google Cloud console with the sofarch account: new project `MyMemo`; enable **Google Drive API**;
  OAuth consent screen (Internal if offered, else External → **Publish app / In production**), scope `drive.file`;
  Credentials → OAuth client ID, type **Web application**, authorised redirect URIs = the two Global Constraints values.
  Gives Claude the **client ID** (public). Keeps the client secret for step 3.
- [ ] **Step 2 (user):** Cloudflare free account; in a terminal `cd <repo>\sync-helper; npx wrangler login`.
- [ ] **Step 3 (user):** `npx wrangler secret put GOOGLE_CLIENT_SECRET` and paste the secret.
- [ ] **Step 4 (Claude):** put the client ID in `wrangler.toml` and in index.html (`const GOOGLE_CLIENT_ID=…`),
  `npx wrangler deploy`, put the Worker URL in index.html (`const SYNC_HELPER=…`); `curl -X OPTIONS` from an allowed origin → 204.
- [ ] **Step 5: Commit** "sync: client id + helper url".

### Task 5: Drive client

**Files:** Modify `src/sync-drive.js`.

**Interfaces (global `SyncDrive`):**
- `signIn() -> void` — creates verifier + state (sessionStorage), redirects to Google.
- `finishSignIn() -> Promise<{email}|null>` — on page load, if `?code=&state=` match: POST helper `/token`, store
  `refreshToken` + access token/expiry, fetch `about?fields=user(emailAddress)`, `history.replaceState` to drop the query.
- `token() -> Promise<string>` — cached access token or helper `/refresh`; throws `SyncError('auth')` on 400/401 from the helper.
- `ensureFolder() -> Promise<folderId>` — find `appProperties has {key='mymemo' and value='folder'}` and not trashed, else create.
- `list(folderId, sinceIso|null) -> Promise<[{fileId, memoId, version, modifiedTime, deleted}]>` — follows `nextPageToken`.
- `version(fileId) -> Promise<string|null>` (null = gone/trashed); `download(fileId) -> Promise<object>`;
  `upload({folderId, fileId|null, memoId, body, deleted}) -> Promise<{fileId, version, modifiedTime}>` — multipart, `fields=id,version,modifiedTime`.
- `signOut() -> Promise` — revoke at `https://oauth2.googleapis.com/revoke`, forget tokens.
- All requests: one retry after a 401 with a fresh token; `SyncError(kind)` with kind `auth|offline|http`.

- [ ] **Step 1:** Node test with a stubbed `fetch`: helper answering 400 to `/refresh` → `token()` rejects `SyncError('auth')`; `list` follows two pages.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5 (live):** in the preview, sign in, `await SyncDrive.ensureFolder()` twice returns the same id, the folder shows in Drive.
- [ ] **Step 6: Commit** "sync: Drive client".

### Task 6: Sync engine

**Files:** Modify `src/index.html`.

**Interfaces (object `Sync` in index.html):**
- `Sync.enable()` (sign in, then first join), `Sync.disable()`, `Sync.now()`, `Sync.touch(id)` (called at the end of `persist`),
  `Sync.removed(id)` (called in `removeMemo` when an `st` exists → upload tombstone), `Sync.state` ∈ `off|ok|busy|offline|auth`,
  `Sync.onchange` → UI refresh; settings in localStorage `greenmemo.sync` = `{on, email, folderId, lastPoll}` (+ tokens owned by SyncDrive).
- Apply remote = `cleanMemo` → write with `tx put` (not `persist`) → `stPut({id, fileId, rev, sentUpdated: memo.updated})` → `renderList()`;
  if `cur?.id===id` and not dirty: reopen in place keeping `tab` and `pad.scrollTop`; deleted while open → close it + toast "Deleted on another device".
- Conflict = `resolveConflict` → store both, upload both, toast "Edited on two devices · kept both".
- Timers: push debounce 2 s; poll 15 s only while `!document.hidden && navigator.onLine`; `online`/`visibilitychange` → `now()`; backoff per Global Constraints.

- [ ] **Step 1:** Node tests are not practical here (DOM); verify in the preview with two browser profiles signed in to the same account:
  1 create on A → on B within 20 s; 2 edit on B → A's open memo reloads in place; 3 delete on A → gone on B;
  4 edit the same memo on both while B is offline, then online → one conflict copy, both texts kept;
  5 revoke the app at myaccount.google.com/permissions → orange dot, no repeating requests in the Network panel.
- [ ] **Step 2: Commit** "sync: engine".

### Task 7: UI, docs, release

**Files:** Modify `src/index.html`, `README.md`, `CLAUDE.md`; Drive README; Notion note.

- Backup dialog top section: switch **Sync with Google Drive**, e-mail, "Synced N s ago", **Sync now**, **Turn off**;
  dot on the list cloud button and beside the memo title (green / pulsing / grey / orange, tap → dialog);
  footer "Synced with Google Drive · <time>" when on. Hidden where sync is unsupported (Global Constraints).
- [ ] **Step 1:** Build, preview, check the dialog and dots in light and dark mode at phone and iPad widths; the large-picture memo
  (≈5 MB) and the offline cases from Review Focus.
- [ ] **Step 2:** `python src/build.py`, commit, push; live site shows the new version; update the artifact copy from `desktop/www/index.html`.
- [ ] **Step 3:** Docs: README feature line, repo CLAUDE.md "Drive sync" section, Drive README, Notion MyMemo note, root CLAUDE.md status.
- [ ] **Step 4:** User test on the real iPad (Safari) + PC (Edge).

Phase 2 (Windows app sign-in through the system browser) gets its own plan after phase 1 works.
