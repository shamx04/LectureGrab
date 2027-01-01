#!/bin/sh
# Installs LectureGrab for good in Arch Linux's own Firefox, which accepts unsigned add-ons from the system
# folder, with the helper that shows your folder picker. Run it again to update.
set -eu

main() {
  from="${LECTUREGRAB_FROM:-https://github.com/shamx04/LectureGrab/releases/latest/download}"
  addon='/usr/lib/mozilla/extensions/{ec8030f7-c20a-464f-9b0e-13a3a9e97384}/lecturegrab@shamx04.github.io.xpi'
  host='/usr/lib/mozilla/native-messaging-hosts/lecturegrab.json'
  helper='/usr/lib/lecturegrab/lecturegrab-helper'

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$from/LectureGrab-firefox-unsigned.xpi" -o "$tmp/addon.xpi"
  curl -fsSL "$from/LectureGrab-firefox-helper.tar.gz" | tar xz -C "$tmp"

  echo 'Installing for the whole computer, so this needs your password.'
  sudo install -Dm644 "$tmp/addon.xpi" "$addon"
  sudo install -Dm644 "$tmp/lecturegrab.json" "$host"
  sudo install -Dm755 "$tmp/lecturegrab-helper" "$helper"

  command -v zenity >/dev/null || command -v kdialog >/dev/null || echo 'To choose folders, also install zenity: sudo pacman -S zenity'
  cat <<END

Done. Close Firefox completely, open it again, and press Enable when it asks about LectureGrab.
To remove it: sudo rm '$addon' '$host' '$helper'
END
}

main
