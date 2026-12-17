# MyMemo for Android (Capacitor)

The same app as the web version, packed into a native Android app with [Capacitor](https://capacitorjs.com).
The code is still `../src/index.html`; this folder only holds the Android shell.

- App id `com.mahirogoto.mymemo`, Capacitor 9, compile/target SDK 37, min SDK 26 (Android 8).
- Inside the app, export PNG and Backup open Android's share sheet (Save to Drive, Files, …) via the
  Filesystem + Share plugins, and the service worker is skipped (`NATIVE` in `src/index.html`).
- Memos live in the app's own storage (IndexedDB inside the app), separate from the web version.
  Move memos between them with Backup → Restore.

## Build an APK (second PC)

Tools: Java 21 = conda env `android`, Android SDK = `C:\Android\Sdk`, Node = conda env `node`.

```powershell
$env:JAVA_HOME="C:\ProgramData\anaconda3\envs\android\Library"; $env:ANDROID_HOME="C:\Android\Sdk"
$env:JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=C:\Android\tmp"   # Java pipe fix on this PC
$env:PATH="C:\ProgramData\anaconda3\envs\node;$env:PATH"
C:\ProgramData\anaconda3\python.exe src\build.py      # also writes native\www\index.html
cd native; npx cap sync android; cd android
.\gradlew.bat assembleRelease                          # -> app\build\outputs\apk\release\app-release.apk
```

Before building an update, raise `versionCode` in `android/app/build.gradle` by 1.

## Signing

`android/keystore.properties` (git-ignored) is a copy of `android_signing\keystore.properties` in the Drive folder
`Projects\002_KURAHA CODE\004_MyMemoApp_for_mobileApp`. It points to `mymemo-release.jks` there.
**Always sign with that key**: Android only installs an update over the app when the key is the same.

## Other files

- `make_icons.py` redraws the launcher icons and splash screens (`python native/make_icons.py`).
- `www/` and `node_modules/` are generated (git-ignored). After cloning: `cd native; npm install`.

## Drive sync (1.1, versionCode 2)
`@capacitor/browser` opens Google sign-in in a browser tab; the intent filter `mymemo://signin` in
`AndroidManifest.xml` brings the answer back (App plugin `appUrlOpen`).
