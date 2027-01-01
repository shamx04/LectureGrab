# LectureGrab

Finds the files in all your Google Classroom classes and downloads the new ones into `Downloads/Lectures/<class>/`.
Works in Brave, Chromium, Chrome and Edge. It uses the Google login already in the browser; nothing is sent anywhere else.

## Install

1. Open `brave://extensions` (or `chrome://extensions`).
2. Turn on **Developer mode** (top right).
3. Press **Load unpacked** and choose this folder.
4. Pin LectureGrab from the puzzle-piece menu.

## Use

1. Open Classroom with your university account, then click the LectureGrab icon. It picks up that account.
2. Press **Find lectures**. A small window opens and goes through your classes. Leave it open and uncovered.
3. Untick what you don't want, or filter (e.g. `lecture`), then press **Download**.

Files you already downloaded are hidden next time. If the browser asks where to save every file, turn off
"Ask where to save each file" in its download settings.

## Good to know

- Google Docs and Slides are saved as PDF, Sheets as XLSX. Uploaded PPTX, DOCX and PDF files stay as they are.
- Drive folders, YouTube videos and other links are listed with **Open**, not downloaded.
- If a teacher turned off downloading for a file, it is marked as blocked.
- "View more" is only recognised with Classroom in English.

## Code

- `scan.js` reads Classroom's pages. If Google changes the site, fix it here.
- `links.js` turns links into download addresses.
- `app.js` is the page: scanning, list and downloads. `background.js` opens it.

## License

[MIT](LICENSE)
