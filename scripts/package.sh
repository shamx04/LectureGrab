#!/usr/bin/env bash
# Builds what a release contains, in dist/. The zip is also what the Chrome Web Store takes.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist/LectureGrab
cp -r manifest.json ./*.js ./*.html ./*.css icons LICENSE dist/LectureGrab/
cp install.sh install.ps1 dist/
(cd dist && zip -qr LectureGrab.zip LectureGrab && tar czf LectureGrab.tar.gz LectureGrab)
(cd dist/LectureGrab && zip -qr ../LectureGrab-webstore.zip . && cp ../LectureGrab-webstore.zip ../LectureGrab-firefox-unsigned.xpi)
rm -r dist/LectureGrab
ls -l dist
