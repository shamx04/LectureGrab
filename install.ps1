# LectureGrab for Windows: downloads the newest release to your user folder.
# Browsers don't let a script add an extension, so it ends by showing the last clicks.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $url = if ($env:LECTUREGRAB_URL) { $env:LECTUREGRAB_URL } else { 'https://github.com/shamx04/LectureGrab/releases/latest/download/LectureGrab.zip' }
  $dir = Join-Path $HOME 'LectureGrab'
  $manifest = Join-Path $dir 'manifest.json'

  if ((Test-Path $dir) -and -not ((Test-Path $manifest) -and (Select-String -Quiet 'LectureGrab' $manifest))) {
    throw "$dir already exists and isn't LectureGrab. Move it, then run this again."
  }
  if (Test-Path (Join-Path $dir '.git')) { throw "$dir is a git copy. Update it with git pull." }

  $tmp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    $zip = Join-Path $tmp 'lg.zip'
    if (Test-Path $url) { Copy-Item $url $zip } else { Invoke-WebRequest $url -OutFile $zip -UseBasicParsing }
    Expand-Archive $zip $tmp
    New-Item -ItemType Directory -Force $dir | Out-Null
    Copy-Item (Join-Path $tmp 'LectureGrab\*') $dir -Recurse -Force
  } finally {
    Remove-Item $tmp -Recurse -Force
  }
  try { Set-Clipboard $dir } catch { }

  Write-Host @"

LectureGrab is in $dir (copied)

Last step, in Chrome, Brave or Edge:
  1. Open chrome://extensions
  2. Turn on Developer mode
  3. Press "Load unpacked" and choose $dir

Updating? Press the reload arrow on LectureGrab there instead.
"@
}
