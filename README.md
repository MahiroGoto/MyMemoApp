# MyMemo

A soft green memo app for phone and tablet (Android + iPad): type, draw and add pictures, stacked in layers.

- Install: open https://mahirogoto.github.io/MyMemoApp/ and use **Add to Home Screen** (Safari) or **Install app** (Chrome).
- On iPad/iPhone, the home-screen app and a Safari tab keep **separate** memos: write in the installed app.
- Works offline. Memos are stored on the device (IndexedDB). With **Sync with Google Drive** on, they are also kept
  in your own Google Drive and appear on your other devices (see below); with it off, nothing leaves the device.
- Updates: when a new version is published, the app shows **"New version ready — tap to update"**.
- **Android app:** a Capacitor build of the same page (`native/`). **Windows app:** a Tauri build (`desktop/`), installed
  with `MyMemo_<ver>_x64-setup.exe`; Export and Backup open the Windows Save dialog. Each keeps its own memos.

## Features

- **Type:** per-selection size (S/M/L/XL), colour, bold and italic.
- **Draw:** pen, marker, dashed and dotted lines, eraser. With an **Apple Pencil**, the pen line follows pressure
  and leaning the pencil shades a wider line; fingers then scroll and a resting palm is ignored.
- **Pictures:** add from the photo picker or paste; drag to move, pinch or drag the corner to resize.
- **Layers:** ink, text and picture layers. Show/hide, opacity, rename, reorder, delete.
  - Floating layer buttons under the ribbon: tap to switch, **hold and drag** to reorder,
    **＋** to add an ink layer, a text layer or a picture.
  - Extra text layers start below the existing text, each in its own colour (changeable in Layers → Text colour).
- **Paper:** white, dots (default) or grid.
- **One Undo/Redo** for typing and drawing.
- **Export** a memo as PNG.
- **Backup & restore:** the cloud icon on the memo list saves all memos to one file (choose Google Drive in the
  share sheet) and restores from it; the newer copy of a memo wins and nothing is deleted.

## Sync with Google Drive (web version)

Turn it on with the cloud icon on the memo list → **Sync with Google Drive**, and sign in with Google. Do the same on
each device (PC browser, iPad Safari, phone browser).

- **Each memo has its own switch:** the cloud button beside a memo's title (filled green = synced). New memos stay
  on the device until you turn theirs on. Turning it off removes the memo from Drive and from your other devices;
  it stays on this one. Synced memos show a small cloud on the memo list.
- Each synced memo is one file in the Drive folder **MyMemo sync**. MyMemo can only see files it made itself.
- Changes go up about 2 s after you stop typing. Other devices check every 15 s while the app is open, and an
  open memo updates in place.
- Offline edits wait and go up later. If a memo was changed on two devices at once, both versions are kept: the
  older one becomes "… (conflict copy)". An edit beats a delete.
- The dot on the cloud icon: green synced, pulsing busy, grey offline, orange "sign in again".
- **Android and Windows apps (1.1):** the same switch. Sign-in opens your browser; afterwards it hands you back to
  MyMemo (allow "Open MyMemo?", or tap **Back to MyMemo**).
- Sign-in goes through a small helper on Cloudflare (`sync-helper/`, it keeps the Google client secret).
  Setup notes are in its README.

## Editing

Edit `src/index.html`, run `python3 src/build.py` (it sets a new version automatically), then commit and push.
Tests: `node --test tests/` (the sync rules, the Drive client, the helper and a two-device sync run).
See `CLAUDE.md` for the design notes.
