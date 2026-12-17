# Live sync through Google Drive — design (17 Dec 2026)

## Why
Mahiro writes memos on the PC and on the iPad (browser version) and wants the same memos on both without
Backup → Restore by hand. The sync goes through his own Google Drive. No other server holds memo content.

## Goals
- A memo edited on one device appears on the other within ~15–20 s while both apps are open, and at once when an
  app is opened or brought back to the front.
- Works in the web app (iPad Safari, Edge/Chrome on the PC; phase 1) and in the Windows app (Tauri; phase 2).
- Sign in once per device; after that sync never asks again (silent renewal through a small helper, see Auth).
- Offline still works; changes go up when the connection is back.
- Nothing is lost: when both sides changed the same memo, both versions are kept.

## Non-goals
- Letter-by-letter live typing (Google-Docs style), sharing memos with other people, sync for the Android
  (Capacitor) app or the Claude artifact copy (the switch is hidden there), version history beyond Drive's own.

## Anti-goals
- Memo content passing through any server other than Google's.
- A sync that silently overwrites one device's edits with another's.
- Sync on by default: it stays off until the user turns it on on that device.

## Approaches considered
1. **Google Drive API from the page + small token helper (chosen).** The page talks to Drive directly; a Cloudflare
   Worker only swaps sign-in codes for tokens (it holds the OAuth client secret). Silent renewal, memos never touch the Worker.
2. Drive API from the page alone (Google's browser sign-in). No helper, but the sign-in lasts 1 h and Safari only allows
   renewing it after a tap. The user chose the helper to avoid the tap.
3. Drive for desktop folder (G:) on the PC. Not reachable from the iPad browser, and a drive.file app cannot see files
   written by Drive for desktop, so the iPad side would still need approach 1. Dropped.
PC side: both the web app (first) and the Windows app (second), per the user.

## What the user sees
- The cloud button on the memo list opens the Backup dialog; it gets a new top section
  **Sync with Google Drive** with a switch. Turning it on goes to Google's sign-in page and back.
  When on it shows the account e-mail, "Synced 12 s ago", **Sync now** and **Turn off**.
- A small dot on the cloud button (list) and beside the title (memo): green = synced, pulsing = syncing,
  grey = offline, orange = needs sign-in again (tap → dialog).
- The footer line "Stored only on this device · …" becomes "Synced with Google Drive · <time>" when sync is on.
- A memo changed on another device updates in the list; if it is open here and has no unsaved edits here, it reloads
  in place (same tab, same scroll position). If it was being edited here, see Conflicts.
- A conflict creates a second memo titled "<title> (conflict copy)"; a toast says so.

## Storage in Drive
- Folder **`MyMemo sync`** in My Drive (created by the app, visible to the user). Scope `drive.file`: the app sees only
  the files it created, nothing else in the Drive.
- One file per memo: `<memoId>.json`, JSON of the memo object exactly as stored locally, `appProperties.memoId`.
- A deleted memo becomes a tombstone: the same file with `{"id", "deleted": true, "updated"}` (kept, a few bytes).
- Revision = the Drive file's `version` number (server side, so device clocks don't matter for detecting change).

## Local sync state
- New IndexedDB object store `sync` (DB version 1 → 2): per memo `{id, fileId, rev, sentUpdated}`:
  `rev` = Drive version last seen/written, `sentUpdated` = the memo's `updated` stamp at that time.
  A memo is **dirty** when `memo.updated > sentUpdated` (or it has no entry).
- localStorage `greenmemo.sync`: `{on, email, folderId, lastPoll (server time), refreshToken}`.

## Sync loop
- **Push:** 2 s after a memo's last `persist`, and on pagehide/visibility-hidden: for each dirty memo, check the remote
  `version` (one small request); if it still equals `rev`, upload; store the new `version` and `sentUpdated`.
  If it changed → conflict handling. Deleting a memo (also the silent removal of an emptied memo) uploads a tombstone.
- **Pull:** every 15 s while the page is visible, on becoming visible, after sign-in, and on "Sync now":
  list files in the folder with `modifiedTime > lastPoll − 60 s` (fields id, version, modifiedTime, appProperties);
  for each whose `version` ≠ local `rev`: download; if the local memo is not dirty → replace it (or delete it for a
  tombstone); if dirty → conflict handling. Paused while hidden or offline.
- **First turn-on on a device:** list all files; remote-only → download; local-only → upload; both: identical → just record;
  different → the one with the newer `updated` keeps the memo, the other becomes a conflict copy.
- **Conflicts:** the version with the newer `updated` stamp keeps the memo id; the other is saved as a new memo
  "(conflict copy)" and uploaded. Edits beat deletes: a dirty memo whose remote is a tombstone is uploaded again.
- Errors back off (15 s → 1 min → 5 min); 401 → refresh token once; refresh fails → orange dot.

## Auth (web, phase 1)
- Google OAuth "Web application" client in a Google Cloud project the user creates (steps in the plan); authorised
  redirect `https://mahirogoto.github.io/MyMemoApp/`; consent screen "Internal" if the sofarch account is Google Workspace,
  otherwise "External" and **In production** (drive.file is non-sensitive, so no Google review; Testing mode would expire
  the refresh token after 7 days).
- Sign-in = authorization-code flow with PKCE by full-page redirect (no pop-ups, so Safari is fine). The page sends the code
  + verifier to the Worker `/token`; the Worker adds the client secret, calls Google, returns access + refresh token.
  Renewal: page → Worker `/refresh` with the refresh token → new access token. The refresh token stays on the device.
- **Worker** (`sync-helper/` in the repo, Cloudflare free plan): two POST routes, CORS only for
  `https://mahirogoto.github.io` and `http://localhost:8766` (testing), secret `GOOGLE_CLIENT_SECRET` set by the user,
  never sees memo content, keeps no data. The client ID is public and lives in the page.
- Turning sync off: forgets the tokens on this device and calls Google's revoke; memos stay on the device and in Drive.

## Windows app (phase 2)
- Same JS sync code. Sign-in through the system browser with a "Desktop app" OAuth client and a loopback redirect
  (`http://127.0.0.1:<port>`), handled by a small Rust command (tauri-plugin-opener + a one-shot local listener);
  the desktop client can hold its own secret, so no Worker is needed there. Tokens kept in the app's data folder.

## Testing
- The merge/conflict decisions are pure functions, tested with Node's test runner.
- Drive calls are tested against the real Drive after setup, with two browsers (Chrome + Edge) standing in for PC and
  iPad: create, edit, delete, offline edit, simultaneous edit (conflict copy), open-memo live reload.
- Then on the real iPad (Safari) by the user.

## Left to the builder
- Exact dot colours/animation, wording of toasts, request batching, the Worker's code layout.
