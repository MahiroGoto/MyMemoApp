# MyMemo

A soft green memo app for phone and tablet (Android + iPad): type, draw and add pictures, stacked in layers.

- Install: open https://mahirogoto.github.io/MyMemoApp/ and use **Add to Home Screen** (Safari) or **Install app** (Chrome).
- On iPad/iPhone, the home-screen app and a Safari tab keep **separate** memos: write in the installed app.
- Works offline. Memos are stored only on the device (IndexedDB) — nothing is sent to a server.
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

## Editing

Edit `src/index.html`, run `python3 src/build.py` (it sets a new version automatically), then commit and push.
See `CLAUDE.md` for the design notes.
