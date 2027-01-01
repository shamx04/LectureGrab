# <img src="icons/logo.svg" width="36" alt=""> LectureGrab

**[Website and easy install](https://shamx04.github.io/LectureGrab/)**

Open a Google Classroom class, press the round button, tick the files you need, pick a folder, press **Download**. It all happens in a panel on the page.

A browser extension for **Windows, macOS and Linux**. It uses the Google login already in your browser and sends nothing anywhere else.

| Browser | Works | Save to |
|---|---|---|
| Chrome, Chromium, Edge, Opera, Vivaldi | Yes | Any folder |
| Brave | Yes | Downloads, or any folder after [one setting](#brave-any-folder) |
| Firefox on Arch Linux | Yes | Any folder |
| Firefox elsewhere | Until you close Firefox | Downloads |
| Safari | No | |

## Install

The [website](https://shamx04.github.io/LectureGrab/#install) shows the steps for your browser. In short:

### Chrome, Chromium, Edge, Brave, Opera, Vivaldi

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
curl -fsSL https://github.com/shamx04/LectureGrab/releases/latest/download/install-firefox-arch.sh | sh
```

Elsewhere, Firefox keeps only add-ons signed by Mozilla. To try it until you close Firefox, download [the add-on](https://github.com/shamx04/LectureGrab/releases/latest/download/LectureGrab-firefox-unsigned.xpi), open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose the file.

## Use

1. Open a class in Google Classroom and press the round LectureGrab button at the bottom right.
2. The panel lists the files from Stream and Classwork, each under the post or announcement it came from.
3. Tick what you need. Search finds files by name or post, and **Select all** ticks what the search shows. The arrows fold posts and sections away, and LectureGrab remembers which.
4. Choose where to save in the list beside **Download**, then press **Download**.

The list is remembered, so next time it's there straight away while LectureGrab checks for new files.

### Brave: any folder

Brave turns folder picking off. Press **Choose a folder**, set *File System Access API* to **Enabled** on the page that opens, and relaunch Brave.

## Good to know

- Google Docs and Slides are saved as PDF, Sheets as XLSX. Uploaded PPTX, DOCX and PDF files stay as they are.
- Drive folders, YouTube videos and other links are listed with **Open**, not downloaded.
- Files your teacher has locked can't be saved.
- Long classes need Classroom in English, so LectureGrab can press "View more".

## Contribute

Issues and pull requests are welcome. There is no build step: edit a file, then press reload on the extensions page.

| File | Does |
|---|---|
| `page.js` | The round button and the panel's frame, on the Classroom page |
| `scan.js` | Reads the class. If Google changes the site, fix it here |
| `app.js`, `app.html`, `app.css` | The panel |
| `links.js` | Turns links into download addresses |
| `save.js`, `background.js` | Save files |
| `helper/` | Shows the folder picker for Firefox, which has none for extensions |

`npm install && npm run test:chrome` runs the extension against a mock Classroom, and `npm run test:firefox` does the same in Firefox. GitHub runs both on Ubuntu, Windows and macOS for every change.

To release, raise the version in `manifest.json` and push a matching tag such as `v0.3.0`. The website is in `docs/`.

LectureGrab is not made by or connected to Google.

## License

[MIT](LICENSE)
