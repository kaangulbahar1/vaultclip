# VaultClip on the phone

Two small native apps around the page the computer serves (`app/phone/`). Downloading happens on the computer; the phone watches the archive, sends links to it and keeps a copy of a video when asked. Nothing goes through a server: phone and computer talk on the same Wi-Fi.

| | iPhone (`ios/`) | Android (`android/`) |
|---|---|---|
| Built with | SwiftUI + WKWebView, `xcodegen` project | Kotlin, no UI library, WebView |
| Runs on | iOS 17 and later | Android 10 and later |
| Reads the code | VisionKit scanner, or typed | Google code scanner (no camera permission), or typed |
| Share sheet | `Share` extension | `ShareActivity` |
| Saves into | Photos | Movies / Pictures / Music › `VaultClip` |
| Id | `com.vaultclip.phone` | `com.vaultclip.phone` |

What the native part does, and the page can't: connect by scanning, remember the computer and find it again when its address changes, take links from the share sheet (and keep them while the computer is away), save into the gallery. The bridge between page and app is `app/phone/shell.ts`.

Rules both apps follow: only addresses inside a private network are accepted, the key is stored on the phone (Keychain on iPhone, app storage excluded from backups on Android), links outside the computer's own page open in the browser.

Before an app shows its key to an address it already knows, it asks `/api/hello` with a random number; only the computer that holds the key's hash can sign the answer. Another device that got the same address on another network can't, so it never sees the key. The connection itself is plain HTTP inside the home network (`docs/DECISIONS.md`, D-050).

## Build and test

The desktop app must be built first (`npm --prefix app run build`). Both runs start the real desktop app with a sample archive and drive the phone app against it: a wrong code, connecting, playing, saving into the gallery, sharing a link, a link shared while the computer is away, disconnecting.

```bash
brew install xcodegen
```
```bash
node mobile/e2e/ios.mjs --device "iPhone 17"
```
```bash
cd mobile/android && ./gradlew assembleDebug lint
```
```bash
node mobile/e2e/android.mjs --serial emulator-5554
```

`ios.mjs` builds the app itself. `android.mjs` needs a running emulator or a phone with USB debugging, and the debug build. `--pictures <folder>` keeps screenshots.

Not covered by these runs: scanning the code with a real camera, and a phone on real Wi-Fi (simulators reach the computer directly).

## Before a store release

- iPhone: `ios/Shared/PrivacyInfo.xcprivacy` declares the one API that needs a reason (app settings) and no tracking. An Apple Developer team in `ios/project.yml` (`DEVELOPMENT_TEAM`), then archive in Xcode. App group `group.com.vaultclip.phone` must exist for the team.
- Android: an upload key (never in this repository), `./gradlew bundleRelease`.
- Version numbers: `ios/project.yml` (`MARKETING_VERSION`) and `android/app/build.gradle.kts` (`versionName`, `versionCode`).
