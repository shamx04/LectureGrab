#!/usr/bin/env bash
# Builds what a release contains, in dist/.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist/LectureGrab
cp -r manifest.json ./*.js ./*.html ./*.css icons LICENSE dist/LectureGrab/
cp install.sh install.ps1 install-firefox-arch.sh dist/
(cd dist && zip -qr LectureGrab.zip LectureGrab && tar czf LectureGrab.tar.gz LectureGrab)
(cd dist/LectureGrab && zip -qr ../LectureGrab-webstore.zip .)
rm -r dist/LectureGrab
node scripts/firefox.js dist/firefox
(cd dist/firefox && zip -qr ../LectureGrab-firefox-unsigned.xpi .)
rm -r dist/firefox
tar czf dist/LectureGrab-firefox-helper.tar.gz -C helper lecturegrab-helper lecturegrab.json
ls -l dist
