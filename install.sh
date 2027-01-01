#!/bin/sh
# LectureGrab for Linux and macOS: downloads the newest release to ~/LectureGrab.
# Browsers don't let a script add an extension, so it ends by showing the last clicks.
set -eu

main() {
  url="${LECTUREGRAB_URL:-https://github.com/shamx04/LectureGrab/releases/latest/download/LectureGrab.tar.gz}"
  dir="$HOME/LectureGrab"

  if [ -e "$dir" ] && ! grep -qs LectureGrab "$dir/manifest.json"; then
    echo "$dir already exists and isn't LectureGrab. Move it, then run this again." >&2
    exit 1
  fi
  if [ -e "$dir/.git" ]; then
    echo "$dir is a git copy. Update it with: git -C \"$dir\" pull" >&2
    exit 1
  fi

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$url" -o "$tmp/lg.tar.gz"
  tar xzf "$tmp/lg.tar.gz" -C "$tmp"
  mkdir -p "$dir"
  cp -R "$tmp/LectureGrab/." "$dir/"

  copied=''
  if command -v pbcopy >/dev/null 2>&1; then printf %s "$dir" | pbcopy && copied=' (copied)'
  elif [ -n "${WAYLAND_DISPLAY:-}" ] && command -v wl-copy >/dev/null 2>&1; then printf %s "$dir" | wl-copy >/dev/null 2>&1 && copied=' (copied)'
  elif [ -n "${DISPLAY:-}" ] && command -v xclip >/dev/null 2>&1; then printf %s "$dir" | xclip -selection clipboard >/dev/null 2>&1 && copied=' (copied)'
  fi

  cat <<END

LectureGrab is in $dir$copied

Last step, in Chrome, Chromium, Brave or Edge:
  1. Open chrome://extensions
  2. Turn on Developer mode
  3. Press "Load unpacked" and choose $dir

Updating? Press the reload arrow on LectureGrab there instead.
END
}

main
