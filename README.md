# Merible Reader

Finds every EPUB, PDF, comic (CBZ) and plain-text (TXT) book in a folder (and all subfolders), shows the books as a cover library, and opens them in a built-in reader. It remembers your place in every book.

## Features

- **Library:** covers, search, sort, filters by type (EPUB, PDF, Comics, Text) and by status (Not started, In progress, Finished), percent read and reading time on every book.
- **Reading stats:** total reading time, the last 7 days, day streak, books finished, a 14-day chart and your most-read books. Time counts only while you are actively reading.
- **Bookmarks:** bookmark any page (Ctrl+D), see them all in the side panel and jump back.
- **Highlights and notes:** select text, pick one of four colors, add a note. Works in EPUB, TXT and PDF. Copy or save all highlights as a Markdown file.
- **Dictionary:** select a word and tap *Define* (English definitions from dictionaryapi.dev; a Wiktionary link for every language). Needs internet.
- **Search inside a book** (Ctrl+F) for EPUB, TXT and PDF, with matches marked on the page.
- **Read aloud:** uses the voices on your device (Windows speech voices; Android's text-to-speech engine), with voice and speed settings, pause/resume, and page turning that follows along.
- **Reading fonts:** Book default, Serif, Sans-serif, Literata, Atkinson Hyperlegible, Lexend (the last two are designed for easier reading), Monospace; letter/word spacing and text alignment. Web fonts load when online; offline the book uses a similar installed font.
- **Comics (CBZ):** single page, two-page spreads, scroll, zoom and right-to-left (manga). ComicInfo.xml titles are used when present.
- **Text files (TXT):** chapters are detected automatically. Small files and files like README or LICENSE are skipped (turn TXT off in Settings → Library).

One shared app (`www/index.html`) with two shells:

| Platform | Shell | Output |
|---|---|---|
| Windows | Electron (`electron/`) | `Merible-Reader-Setup-1.1.0.exe` (installer) and `Merible-Reader-Portable-1.1.0.exe` |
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
