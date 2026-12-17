# MyMemo for Windows (Tauri 2)

The same page as the web app, in a Windows window. `src/build.py` copies it to `desktop/www/index.html`.

- Installer: `MyMemo_<ver>_x64-setup.exe` (NSIS, installs for the current user only, no admin needed; Start menu entry,
  uninstall from Windows Settings → Apps). It uses Windows' built-in WebView2 (downloads it if missing).
- In the page, `DESKTOP` (= `window.__TAURI__` present) sends PNG export and Backup to the Rust command `save_file`
  (`src-tauri/src/lib.rs`), which opens the Windows Save dialog. No service worker.
- Memos live in `%LOCALAPPDATA%\com.mahirogoto.mymemo\` (separate from the browser and phone versions; use Backup → Restore).

## Build (second PC)

Needs Rust (rustup, MSVC toolchain), Visual Studio 2022 Build Tools (C++ workload + Windows SDK) and Node.

```powershell
$env:PATH="$env:USERPROFILE\.cargo\bin;C:\ProgramData\anaconda3\envs\node;$env:PATH"
C:\ProgramData\anaconda3\python.exe src\build.py      # from the repo root
cd desktop; npm install; npx tauri build
```

Output: `src-tauri\target\release\bundle\nsis\MyMemo_<ver>_x64-setup.exe` (and the bare `mymemo.exe`).
For a new release raise `version` in `src-tauri/tauri.conf.json` (and `Cargo.toml`); the installer replaces the old app
and keeps the memos. Icons: `python make_icon.py` then `npx tauri icon app-icon.png` (delete the android/ios folders it adds).
The first build takes ~7 min (Rust compiles all crates); later builds are faster.

## Drive sync (1.1.0)
`tauri-plugin-deep-link` registers `mymemo://` (installer + `register_all` at start), `tauri-plugin-single-instance`
forwards a link to the open window, `tauri-plugin-opener` opens the browser for Google sign-in.
