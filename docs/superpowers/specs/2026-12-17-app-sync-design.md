# Drive sync in the Android and Windows apps — design (17 Dec 2026)

**Why:** the user wants the same synced memos in the Android app and the Windows app, not only in browsers.
Everything after sign-in is the web version's sync, unchanged (per-memo switch, `MyMemo sync` folder, conflicts, deletes).

**Approaches** (how the Google sign-in gets back into the app; Google refuses sign-in inside an app's web view):
- **A. Return through the sign-in helper (chosen by the user).** Browser → Google → helper page → `mymemo://` app link
  → the app finishes sign-in. One redirect address added to the existing Google client; one code path for both apps.
- B. Native per platform (Android account picker; Windows desktop client + local address). Two new Google clients and two
  code paths. Dropped: more setup and code for a slightly smoother Android sign-in.
- C. Mixed. Dropped: no saving over A.

**Flow (both apps)**
1. Turning sync on opens the system browser (Android: in-app browser tab; Windows: default browser) at Google's sign-in,
   with redirect `https://mymemo-sync-helper.mahirogoto.workers.dev/app-return`, PKCE and a random state (kept in the
   app's localStorage, as on the web).
2. Google sends the browser to the helper's `/app-return`. The helper does NOT exchange the code: it shows a small page
   that opens `mymemo://signin?code=…&state=…` at once, with a "Back to MyMemo" button in case the browser waits for a tap.
3. The app receives the link (Android: Capacitor App `appUrlOpen`; Windows: tauri deep-link + single-instance, so the
   link reaches the open window), closes the in-app browser tab on Android, checks the state and exchanges the code
   through the helper's `/token` with its PKCE verifier. A stolen link is useless without that verifier.
4. From there the app uses Drive exactly like the web version.

**Changes**
- Helper: new `GET /app-return`; `/token` accepts the app-return redirect; allowed origins add `https://localhost`
  (Android app) and `http://tauri.localhost` (Windows app).
- Google Cloud (user): add the redirect URI `https://mymemo-sync-helper.mahirogoto.workers.dev/app-return` to the
  existing Web client.
- Page: sync is on in the apps (still off in the Claude artifact). `SyncDrive.create` gets `openUrl` (how to open the
  browser) and an app redirect; `finishSignIn(url)` reads the given link instead of the page address.
- Android: `mymemo` scheme intent filter, `@capacitor/browser`; versionCode 2 / 1.1, signed with the existing key.
- Windows: `tauri-plugin-deep-link` (scheme registered by the installer), `tauri-plugin-single-instance`,
  `tauri-plugin-opener`; version 1.1.0 installer.

**Testing:** unit tests for the helper page and the app sign-in path. Android emulator and Windows: the app link round
trip with a test link by Claude; the real Google sign-in by the user (Claude does not type passwords), then a two-device
check (app ↔ browser).

**Left to the builder:** the helper page's look and wording.
