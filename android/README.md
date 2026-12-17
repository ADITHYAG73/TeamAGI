# TeamAGI Android wrapper

A minimal native Android shell around the TeamAGI PWA. It is a single `Activity` with a
`WebView` that loads the real app from `http://127.0.0.1:8080/`; on the phone that address is
tunnelled to your computer over USB or Wi-Fi with `adb reverse tcp:8080 tcp:8080`. There is no
copy of the web app inside the APK: whatever the Go server serves on port 8080 is what the phone
shows.

| | |
|---|---|
| Package / applicationId | `ai.teamagi.app` |
| App name | TeamAGI |
| minSdk / targetSdk / compileSdk | 26 (Android 8.0) / 35 / 35 |
| Language / deps | Java 17, plain `android.app.Activity` + `android.webkit.WebView`, **no AndroidX/Kotlin dependencies** |
| Start URL | `http://127.0.0.1:8080/` |
| CI workflow | `.github/workflows/android.yml` |
| Artifact | `teamagi-debug-apk` (contains `app-debug.apk`, kept 14 days) |

What the shell does:

- WebView: JavaScript, DOM storage, database, media autoplay without a gesture, mixed content
  allowed (localhost HTTP), `setWebContentsDebuggingEnabled(true)` on debuggable builds.
- `window.open()` / `target="_blank"` and non-localhost links open in the system browser via
  `Intent.ACTION_VIEW`; `127.0.0.1:8080` / `localhost:8080` links stay in the WebView.
- Back button walks WebView history, then exits.
- If the main page fails to load, a native "Can't reach TeamAGI" overlay with a **Retry** button
  is shown (the WebView's own error page is never what you see).
- `VIBRATE` permission so `navigator.vibrate()` works; `usesCleartextTraffic="true"` so
  `http://127.0.0.1:8080` is allowed.
- `onPause` / `onResume` forward to the WebView, state is saved across process death, and a
  crashed renderer is recovered by recreating the activity.
- Edge-to-edge layout: system bars are transparent with white icons over `#0b0f14`; the root
  view is padded by system-bar, cutout and IME insets so the page is never under the status bar
  or keyboard (Android 15 enforces edge-to-edge for targetSdk 35, so this is handled explicitly).
- Splash: `#0b0f14` window background (pre-Android 12) and `#0b0f14` + TeamAGI mark system splash
  (Android 12+). Adaptive launcher icon uses the same mark as `web/public/icon.svg`.

---

## 1. Build the APK in GitHub Actions

The APK is built in CI (no Android SDK needed on the laptop). The workflow runs on
`workflow_dispatch` and on any push that touches `android/**` or the workflow file itself.

From the repo root (private repo, so `gh auth login` must be done once):

```bash
# Trigger a build on the branch (or omit --ref for the default branch)
gh workflow run android.yml --ref ag-nexus-hakcathon

# Watch it (or open the Actions tab in the browser)
gh run watch "$(gh run list --workflow=android.yml --limit 1 --json databaseId -q '.[0].databaseId')"

# Download the artifact into ./android-dist/
RUN_ID=$(gh run list --workflow=android.yml --limit 1 --json databaseId,conclusion -q '.[] | select(.conclusion=="success") | .databaseId' | head -n1)
gh run download "$RUN_ID" -n teamagi-debug-apk -D android-dist

ls -la android-dist/app-debug.apk
```

`gh run download` puts `app-debug.apk` at `android-dist/app-debug.apk`. The artifact name is
`teamagi-debug-apk` and it is kept for 14 days.

## 2. Start the TeamAGI server on the computer

In one terminal, from the repo root:

```bash
make dev          # builds the PWA + Go binary and serves http://127.0.0.1:8080
```

Check `curl -sI http://127.0.0.1:8080/ | head -1` returns `HTTP/1.1 200 OK` (or `HTTP/2 200`).
Leave this terminal running for the whole demo.

## 3. Pair the phone over wireless debugging

Prerequisites: Android 11+ phone and Mac on the **same Wi-Fi**, `adb` installed on the Mac
(`brew install --cask android-platform-tools` if `adb version` fails), and the APK downloaded in
step 1.

On the phone:

1. **Settings → About phone →** tap **Build number** 7 times to enable Developer options.
2. **Settings → System → Developer options →** enable **Wireless debugging** (keep the phone
   unlocked and on the same Wi-Fi as the Mac).
3. Tap **Pair device with pairing code**. The phone shows a 6-digit code and an `IP:PORT`
   (pairing port — *different* from the connect port in step 4).
4. On the Mac (replace with the IP:port and code shown on the phone):

   ```bash
   adb pair 192.168.1.42:37123 123456
   # -> Successfully paired to 192.168.1.42:37123
   ```

5. Still on the **Wireless debugging** screen, note the `IP address & Port` shown under the
   device name (e.g. `192.168.1.42:41235`), then connect:

   ```bash
   adb connect 192.168.1.42:41235
   adb devices
   # -> 192.168.1.42:41235   device
   ```

If `adb devices` shows `offline`, run `adb disconnect` and `adb connect` again; if the port
changed (it does after toggling Wireless debugging or reconnecting Wi-Fi), use the new port. On
some networks mDNS is blocked and the phone does not appear in `adb mdns services` — the manual
`adb pair` + `adb connect` above still works as long as both devices are on the same subnet.
(As a fallback, USB debugging works identically: plug in, accept the RSA prompt, skip pairing.)

## 4. Reverse-forward port 8080

```bash
adb reverse tcp:8080 tcp:8080
adb reverse --list
# -> <serial> tcp:8080 tcp:8080
```

This makes the phone's `127.0.0.1:8080` reach the Mac's `127.0.0.1:8080`. If several devices
are attached (e.g. an emulator), target the phone explicitly:

```bash
adb -s 192.168.1.42:41235 reverse tcp:8080 tcp:8080
```

The reverse mapping is **lost whenever adb disconnects** (wireless debugging toggled, phone
reconnected, adb server restarted, `adb kill-server`). Re-run `adb reverse tcp:8080 tcp:8080`
after any reconnect — the app's Retry button then recovers without reinstalling.

## 5. Install and open the APK

```bash
adb install -r android-dist/app-debug.apk
# with several devices:  adb -s 192.168.1.42:41235 install -r android-dist/app-debug.apk
# -> Success
```

Then open **TeamAGI** from the phone's app drawer (or `adb shell am start -n ai.teamagi.app/.MainActivity`).
The first launch shows the `#0b0f14` splash and then the real TeamAGI app.

## 6. Troubleshooting

- **"Can't reach TeamAGI" overlay with Retry** — the phone could not load `127.0.0.1:8080`.
  Check, in order: the server is still running on the Mac (`curl -sI http://127.0.0.1:8080/`);
  `adb devices` still lists the phone as `device`; `adb reverse --list` still shows
  `tcp:8080 tcp:8080` (re-run `adb reverse tcp:8080 tcp:8080` if not); then tap **Retry**.
- **Install fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`** — an older build with a different
  signature is installed: `adb uninstall ai.teamagi.app` and install again.
- **Install fails with `no devices/emulators found`** — reconnect wireless debugging and
  re-run `adb connect`.
- **App loads an old page** — the WebView caches assets. Pull-to-refresh is not wired; kill the
  app from Recents and reopen, or rebuild the server (`make dev`) and reopen.
- **Debug the WebView** — on the Mac open `chrome://inspect` in desktop Chrome; the WebView
  appears as `TeamAGI` because `setWebContentsDebuggingEnabled(true)` is set in debug builds.
  Logs: `adb logcat -s chromium TeamAGI`.
- **Vibration** — `navigator.vibrate()` needs the `VIBRATE` permission (declared in the
  manifest) and a phone that is not in silent/DND mode.

## Building locally (optional)

Requires JDK 17 and an Android SDK with `platforms;android-35` and `build-tools;35.0.0`
(`ANDROID_HOME` or `android/local.properties` pointing at it). The wrapper jar is the official
Gradle 8.9 wrapper (checksum matches `gradle-8.9-wrapper.jar.sha256` from services.gradle.org).

```bash
cd android
./gradlew assembleDebug
# -> android/app/build/outputs/apk/debug/app-debug.apk
```

## Layout

```
android/
  gradlew, gradlew.bat, gradle/wrapper/     Gradle 8.9 wrapper (official distribution)
  settings.gradle, build.gradle             AGP 8.7.3, google() + mavenCentral()
  gradle.properties
  app/build.gradle                          namespace ai.teamagi.app, compileSdk 35, minSdk 26
  app/src/main/AndroidManifest.xml          INTERNET + VIBRATE, cleartext, launcher activity
  app/src/main/java/ai/teamagi/app/MainActivity.java
  app/src/main/res/layout/activity_main.xml WebView + offline/Retry overlay
  app/src/main/res/values/                  colors (#0b0f14), strings, theme, splash
  app/src/main/res/values-v31/themes.xml    Android 12+ splash screen
  app/src/main/res/drawable/ic_launcher_foreground.xml
  app/src/main/res/mipmap-anydpi-v26/       adaptive launcher icon
```
