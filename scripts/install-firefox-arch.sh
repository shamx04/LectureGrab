#!/bin/sh
# Installs LectureGrab for good in Arch's own Firefox, which accepts unsigned add-ons from the system folder.
# Run it again to update. To remove: delete the file it prints.
set -eu
cd "$(dirname "$0")/.."
scripts/package.sh >/dev/null
to='/usr/lib/mozilla/extensions/{ec8030f7-c20a-464f-9b0e-13a3a9e97384}/lecturegrab@shamx04.github.io.xpi'
sudo install -Dm644 dist/LectureGrab-firefox-unsigned.xpi "$to"
echo "Installed: $to"
echo 'Now close and reopen Firefox, and press Enable when it asks about LectureGrab.'
