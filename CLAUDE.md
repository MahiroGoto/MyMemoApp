# MyMemo — project notes

MyMemo is a soft-green memo app for phone and tablet (Android + iPad), installed from
**https://mahirogoto.github.io/MyMemoApp/** with "Add to Home Screen" / "Install app".
GitHub Pages serves the repository root of `main`.

## Files

| Path | What it is |
|---|---|
| `src/index.html` | **The source. Edit this.** One self-contained page: HTML, CSS and JS. |
| `src/build.py` | Builds the served app from the source. Run `python3 src/build.py`. |
| `index.html`, `sw.js`, `manifest.webmanifest` | **Generated** by the build. Don't edit by hand. |
| `icon-*.png`, `apple-touch-icon.png` | App icons. Redrawn only if missing, which needs Pillow. |

## Workflow for a change

1. Edit `src/index.html`.
2. Run `python3 src/build.py`. It prints `built <version>`.
   - The version is a hash of the source, so every change gets a new version. It goes into `sw.js` and `<meta name="app-version">`.
3. Test locally by serving the repository root over http and opening it at localhost:
   - `python3 -m http.server 8766`, then open `http://localhost:8766/`
   - The service worker runs on localhost.
4. Commit both the source and the generated files, then push to `main`.
5. Installed apps show **"New version ready — tap to update"** the next time they come to the front. Tapping it saves the open memo and reloads.

The same page also runs as a Claude artifact ("MyMemo",
https://claude.ai/artifact/4pA1Vkqaud6vPpPfKxoLh3), slug `1ee0ecc5-4327-4bdc-887c-b8ed9ecc051e`.
Republish `desktop/www/index.html` there (after `src/build.py`): since the Drive sync, `src/index.html` alone lacks the inlined
`src/sync-core.js` / `src/sync-drive.js` (the `<!--SYNC-->` marker).
- The `<!--PWA-->` marker in the source is where the build inserts the manifest, icon and version tags. In the artifact it stays an empty comment.
- Service-worker code only runs outside Claude: it checks `!window.claude`.
- Inside Claude, PNG and backup saving use the artifact `downloads` capability.

## How the app works (key decisions)

**Storage**
- Memos are stored on the device, in IndexedDB: database `greenmemo` (version 2), store `memos`; store `sync` keeps
  each memo's Drive file id / revision. Nothing goes to a server unless Drive sync is on.
- Keep these names; they are the user's data.
- Older data under localStorage `greenmemo.v1` is migrated on load.

**Memo model**

```
{id, title, html, plain, chars, paper:'plain'|'dots'|'grid', created, updated, active,
 layers:[{id, type:'text'|'ink'|'image', name, visible, opacity,
          strokes?:[{k:'pen'|'marker'|'dash'|'dot', c, w, p:[x,y,…], q?:[width factor per point]}],
          src?, x?, y?, w?, h?}]}
```

- The first text layer always has id `t`; its text stays in `memo.html` (old format). Extra text layers
  (＋ → Text layer, or Layers → Text layer) are full-page too and keep their text in `layer.html`.
  `ed` = the element of the text layer being typed into (`setEd`), `memo.textActive` remembers it.
  `memo.plain` / `chars` cover all text layers (`summarize`). Only layer `t` can't be deleted.
- Text layer fields: `top` (logical px where it starts; a new one starts just below the lowest text) and `color`
  (its default text colour; new layers take the next unused colour of `LAYER_TCOLS`). Layers → "Text colour" changes it.
  Colours given to words in Type (`foreColor`) override the layer colour.
- Layer order runs bottom → top.

**Page geometry**
- The page has a fixed logical width (`LW = 400`) and is scaled to the screen.
- So stroke and image coordinates line up identically on the phone and the iPad. Don't make them screen-relative.

**Rich text**
- Rich text is a `contenteditable`, with per-selection size, colour, bold and italic via `execCommand`.
- `<font size=7>` is converted to `<span style="font-size">`.
- Loaded HTML passes through `clean()`, an allow-list of tags and style properties.

**Tabs and layers**
- **Type:** text formatting.
- **Draw:** pen, marker, dashed, dotted and eraser. With a picture active, one finger moves it and two fingers pinch.
- **Layers:** visibility, order, delete, rename, opacity and size, plus add ink or image and the paper choice.
- Floating grey layer buttons sit under the ribbon, on the paper (the strip above the page is painted as the same paper,
  no band). About 32 px tall. Text → Type tab, Ink → Draw, Picture → move/pinch. ＋ opens a menu: Ink layer / Text layer / Picture.
- New memos start on dot paper.
- Ribbons are compact (about 75% size).

**Export**
- PNG export flattens the visible layers onto the paper.
- The text is drawn character by character from DOM rects.

**Backup and restore**
- Backup is a JSON file `{app:'green-memo', version, memos:[…]}`, saved through the share sheet so it can go to Google Drive. Keep the `app` value: older backups use it.
- Restore merges memos: the newer `updated` wins, and nothing is deleted.

**Saving and dates**
- `persist()` = a real change: stamps `updated`, then saves. `save()` = write only (e.g. the active layer changed).
  Opening or closing a memo must never change `updated`: restore uses it to decide which copy is newer.

**Input**
- Android back: opening a memo pushes a history step; `popstate` closes the memo.
- Apple Pencil: once a pen pointer is seen, fingers scroll instead of drawing, and touches while the pen is down are ignored (palm rejection).
- Apple Pencil pressure + tilt: pen strokes from a pen pointer get `q:[factor per point]` (`penFactor`: pressure
  ~0.4–1.5×, leaning below ~50° widens up to ~3.5×, smoothed). `pen` varies width along the line; marker/dash/dot use
  the average. Strokes without `q` draw as before. Export draws each ink layer on its own canvas first.
- Layer buttons under the ribbon: hold ~0.4 s to lift one, drag left/right to reorder (left = top). A quick swipe still
  scrolls the bar. Undo-able.
- One Undo/Redo across text and layers: `order` / `redoOrder` hold 'T' (a run of typing, browser undo) and 'L' (a layer snapshot in `hist`).

**Memory**
- `scaleFor()` lowers canvas sharpness on long pages with many ink layers, to stay under Safari's canvas limits.
- Layer buttons use 96 px thumbnails (`thumbOf`), not the full picture. Opaque PNGs are stored as JPEG.
- Fonts are cached in `mymemofonts-1`, which survives app updates.

## Drive sync (web version, since 17 Dec 2026)

Design: `docs/superpowers/specs/2026-12-17-drive-sync-design.md`; plan: `docs/superpowers/plans/2026-12-17-drive-sync.md`.
- Code: `src/sync-core.js` (pure rules), `src/sync-drive.js` (Drive API v3 + sign-in), `src/sync-engine.js` (pull → push loop,
  storage passed in). `build.py` inlines all three at `<!--SYNC-->`. Tests in `tests/` (`node --test tests/`, 58).
- Google Cloud project "MyMemo" (sofarch account), Web OAuth client
  `943157608750-fshfk5rd995ug57p6pia2355h873ef15.apps.googleusercontent.com` (public), scope `drive.file`. Redirect URIs:
  `https://mahirogoto.github.io/MyMemoApp/` and `http://localhost:8766/` (add any new origin there AND in the helper).
- Helper: Cloudflare Worker `mymemo-sync-helper` at https://mymemo-sync-helper.mahirogoto.workers.dev (account
  mahirogoto@sofarch.net), code `sync-helper/worker.mjs`. It holds `GOOGLE_CLIENT_SECRET` (set by the user with
  `npx wrangler secret put`; never in the repo). Deploy: `cd sync-helper; npx wrangler deploy` (node env on PATH).
- Drive: folder `MyMemo sync`, one `<memoId>.json` per memo (appProperties memoId / deleted). Deletes leave a small
  tombstone file. Revision = Drive `version`. Push 2 s after an edit, poll 15 s while visible, backoff 15/60/300 s.
- **Per-memo switch** (17 Dec, spec `2026-12-17-memo-sync-switch-design.md`): memo field `sync`; new memos `false`, memos
  from Drive `true`; old memos migrate once at sync start (true if they have a sync record). The engine only sees memos
  with `sync` on (page filters getMemo/allMemos). Off = `sync.removed(id)` (tombstone: other devices delete it, this one
  keeps it); on = `sync.shared(id)` (cancels an unsent tombstone). `#msync` button beside the title; list mark `.syncm`.
- **Revision = our own tag** `appProperties.rev` written by each upload (Drive's `version` rises by itself a few
  seconds after an upload, so it made devices take their own uploads for changes made elsewhere). Old files fall back
  to `version`.
- Conflicts: both kept, the older becomes "<title or first line> (conflict copy)"; edits beat deletes. Before comparing,
  the local copy is tidied with `cleanMemo` like the one from Drive (otherwise identical memos looked different).
- Tokens: localStorage `greenmemo.syncAuth`; sign-in in progress: localStorage `mymemo.oauth`; settings `greenmemo.sync`.
- **Apps (17 Dec, 1.1):** spec `2026-12-17-app-sync-design.md`. `APP=NATIVE||DESKTOP`: sign-in opens the system browser
  (Capacitor Browser / Tauri opener) with redirect `<helper>/app-return`; the helper page opens `mymemo://signin?code&state`;
  the app gets it (Capacitor `appUrlOpen` / tauri deep-link event, single-instance forwards it) → `finishSignIn(link)`.
  Helper origins include `https://localhost` (Android) and `http://tauri.localhost` (Windows). Off only in the artifact.

## The user

- An architect who works on Android and iPad.
- Wants a plan with a simple diagram before any work starts.
- Replies in English or Japanese, matching their message.

## Android app (native/)

- Capacitor 9 shell around the same page: `src/build.py` also writes `native/www/index.html` (no PWA head).
  Build steps, signing and tools are in `native/README.md`. App id `com.mahirogoto.mymemo`.
- In the page, `NATIVE` (= `Capacitor.isNativePlatform()`) switches: `saveFile` → Filesystem (cache) + Share sheet;
  no service worker; the Android Back button (App plugin) closes a dialog/menu, then the memo, then minimises the app.
- Leaving the Type tab clears the text caret as well as blurring: on Android a live caret swallowed the first
  stroke (no pointermove reached the page). The drawing surface also cancels `touchstart` so the browser starts no
  gesture of its own there.

## Windows app (desktop/)

- Tauri 2 shell around the same page: `src/build.py` also writes `desktop/www/index.html`. Build steps in
  `desktop/README.md`. NSIS installer, current-user install, identifier `com.mahirogoto.mymemo`.
- In the page, `DESKTOP` (= `window.__TAURI__?.core`) switches `saveFile` to `desktopSave`: the bytes go as base64 to the
  Rust command `save_file`, which opens the Windows Save dialog (tauri-plugin-dialog) and writes the file. No service worker.
- Tauri sets its own WebView2 flags, so `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (remote debugging) has no effect;
  test the window directly.

## Pages, zoom, bars, swipe (17 Dec 2026, 1.2) — spec `docs/superpowers/specs/2026-12-17-a3-pages-design.md`
- Page = A3 at true size (96 px/in): portrait 1123 × 1587, landscape 1587 × 1123 (`memo.page='l'`, no field = portrait).
  Height = NS whole sheets: grows when content or the scroll reaches the end; recomputed (trimmed) on open.
- Zoom per device (`localStorage mymemo.zoom`, 25–200 %): Ctrl+wheel / Ctrl ± 0, the bottom-left control
  (A3 shape switch · − % +; % toggles 100 % ⇄ fit width), two-finger pinch. `zoomTo()` scales live, `fit(true)` redraws after 250 ms.
- Ink is still one bitmap per layer (user's choice): `scaleFor` lowers sharpness on long memos.
- ≥ 900 px wide: tabs move into the green bar, tools on one thin row (~87 px of chrome).
- Memo list: swipe a card left → Delete button (past half = delete now); toast with Undo (5 s).
