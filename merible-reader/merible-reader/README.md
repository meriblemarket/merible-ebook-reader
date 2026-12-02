# Merible Reader

Finds every EPUB and PDF in a folder (and all subfolders), shows the books as a cover library, and opens them in a built-in reader. It remembers your place in every book.

One shared app (`www/index.html`) with two shells:

| Platform | Shell | Output |
|---|---|---|
| Windows | Electron (`electron/`) | `Merible-Reader-Setup-1.0.0.exe` (installer) and `Merible-Reader-Portable-1.0.0.exe` |
| Android | Capacitor (`capacitor.config.json`) | `app-debug.apk` |

## Easiest: let GitHub build both (no tools to install)

1. Create a new GitHub repository and upload this whole folder (keep the hidden `.github` folder).
2. Open the repo's **Actions** tab. The "Build Merible Reader" workflow runs on every push.
3. When it turns green (~10 min), open the run and download the **Merible-Reader-Windows** and **Merible-Reader-Android** artifacts.

## Build on your own Windows PC

Install [Node.js 20 LTS](https://nodejs.org), then in this folder:

```
npm install
npm start            # try the app
npm run dist:win     # builds the .exe files into dist/
```

## Build the Android app yourself

Install Node.js 20 and [Android Studio](https://developer.android.com/studio), then:

```
npm install
npm run android:init   # first time only: creates android/ and adds storage permissions
npm run android:open   # opens Android Studio → Build → Build APK(s)
```

After you change `www/index.html`, run `npm run android:sync`.

On first launch, Android asks you to turn on **All files access** for Merible Reader. Android requires that permission before an app can search the whole phone for PDFs and EPUBs.

## Notes

- **Windows SmartScreen:** an unsigned `.exe` shows a "Windows protected your PC" warning. Click *More info → Run anyway*, or buy a code-signing certificate for public release.
- **Google Play:** the workflow builds a *debug* APK for sideloading. Play Store release needs a signed release build, and Google reviews the All-files-access permission.
- **Branding:** colors and fonts are the CSS variables at the top of `www/index.html` (`--accent`, `--ink`, `--paper`, …). Replace `build/icon.png`, `build/icon.ico`, and `www/icon-512.png` with your official logo.
