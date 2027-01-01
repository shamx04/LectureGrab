# <img src="icons/logo.svg" width="36" alt=""> LectureGrab

**[Website and easy install](https://shamx04.github.io/LectureGrab/)**

Download lectures from all your Google Classroom classes in one go. Pick a folder, tick the files you need, press **Download**.

A browser extension for **Windows, macOS and Linux** (Arch, Ubuntu and others). It uses the Google login already in your browser and sends nothing anywhere else.

| Browser | Works | Save to |
|---|---|---|
| Chrome, Chromium, Edge | Yes | Any folder you pick |
| Brave | Yes | A folder inside Downloads, or [any folder](#brave-save-to-any-folder) after one setting |
| Firefox on Arch Linux | Yes | A folder inside Downloads |
| Firefox elsewhere | Until you close Firefox | A folder inside Downloads |
| Safari | No | |

## Install

The [website](https://shamx04.github.io/LectureGrab/#install) shows the steps for your browser. In short:

### Chrome, Chromium, Brave, Edge

1. Get the files, either way:
   - Download [LectureGrab.zip](https://github.com/shamx04/LectureGrab/releases/latest/download/LectureGrab.zip) and unzip it somewhere it can stay.
   - Or run one line. Run it again to update.

     Linux and macOS:
     ```sh
     curl -fsSL https://github.com/shamx04/LectureGrab/releases/latest/download/install.sh | sh
     ```
     Windows (PowerShell):
     ```powershell
     irm https://github.com/shamx04/LectureGrab/releases/latest/download/install.ps1 | iex
     ```
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the LectureGrab folder.

Browsers only allow one-click installs from their own stores, and LectureGrab isn't in them yet.

### Firefox

On Arch Linux, whose Firefox accepts unsigned add-ons from the system folder:

```sh
git clone https://github.com/shamx04/LectureGrab.git && ./LectureGrab/scripts/install-firefox-arch.sh
```

Elsewhere, Firefox keeps only add-ons signed by Mozilla. To try it until you close Firefox, download [the add-on](https://github.com/shamx04/LectureGrab/releases/latest/download/LectureGrab-firefox-unsigned.xpi), open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose the file.

## Use

1. Open Google Classroom. Press the round LectureGrab button at the bottom right.
2. Press **Find lectures**. Another window goes through your classes and closes by itself. Leave it in view.
3. Tick the files you need. Search helps, and **Select all** ticks what the search shows.
4. Press **Choose folder** if your browser has it, then **Download**.

Next time the list is there straight away. **Check for new** looks again, and files you already downloaded stay hidden.

### Brave: save to any folder

Brave turns the folder picker off. Press **Use any folder** in LectureGrab, set *File System Access API* to **Enabled** and relaunch Brave.

## Good to know

- Google Docs and Slides are saved as PDF, Sheets as XLSX. Uploaded PPTX, DOCX and PDF files stay as they are.
- Drive folders, YouTube videos and other links are listed with **Open**, not downloaded.
- Files whose teacher turned off downloading can't be saved.
- Classes with a long list need Classroom in English, so LectureGrab can press "View more".

## Contribute

Issues and pull requests are welcome. There is no build step: edit a file, then press reload on the extensions page.

| File | Does |
|---|---|
| `ball.js` | The round button on Classroom |
| `background.js` | Opens the window |
| `app.js`, `app.html`, `app.css` | The window |
| `scan.js` | Reads Classroom's pages. If Google changes the site, fix it here |
| `links.js` | Turns links into download addresses |
| `save.js` | Saves files |

`npm install && npm run test:chrome` runs the extension against a mock Classroom, and `npm run test:firefox` does the same in Firefox. GitHub runs both on Ubuntu, Windows and macOS for every change.

To release, raise the version in `manifest.json` and push a matching tag such as `v0.2.0`. The website is in `docs/`.

LectureGrab is not made by or connected to Google.

## License

[MIT](LICENSE)
