# LectureGrab

Download lectures from all your Google Classroom classes in one go. Pick a folder, tick the files you need, press **Download**.

A browser extension for **Windows, macOS and Linux** (Arch, Ubuntu and others). It uses the Google login already in your browser and sends nothing anywhere else.

| Browser | Works | Save to |
|---|---|---|
| Chrome, Chromium, Edge | Yes | Any folder you pick |
| Brave | Yes | A folder inside Downloads, or [any folder](#brave-save-to-any-folder) after one setting |
| Firefox, Safari | No | |

## Install

1. Press **Code → Download ZIP** on GitHub and unzip it somewhere it can stay. Or `git clone https://github.com/shamx04/LectureGrab.git`.
2. Open `chrome://extensions` (`brave://extensions`, `edge://extensions`).
3. Turn on **Developer mode**.
4. Press **Load unpacked** and choose the LectureGrab folder (the one with `manifest.json` in it).

No Chrome or Brave yet?

- **Windows, macOS:** get [Chrome](https://www.google.com/chrome/) or [Brave](https://brave.com/download/). Edge is already on Windows.
- **Ubuntu:** `sudo snap install chromium`
- **Arch:** `sudo pacman -S chromium`

## Use

1. Open Google Classroom. Press the round green button at the bottom right.
2. Press **Find lectures**. Another window goes through your classes and closes by itself. Leave it in view.
3. Tick the files you need. Search helps, and **Select all** ticks what the search shows.
4. Press **Choose folder**, then **Download**.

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

`npm install && npm test` runs the extension against a mock Classroom. GitHub runs it on Ubuntu, Windows and macOS for every change.

LectureGrab is not made by or connected to Google.

## License

[MIT](LICENSE)
