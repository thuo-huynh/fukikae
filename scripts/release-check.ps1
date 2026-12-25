# Installs (or unzips) published releases on this Windows computer, runs them and looks at what is
# left on disk. For the "Release check" workflow: it writes to %APPDATA%\app.fukikae.desktop.
param([ValidateSet("setup", "msi", "portable")]$Kind, $From, $To)
$ErrorActionPreference = "Stop"
$data = "$env:APPDATA\app.fukikae.desktop"
$library = "$data\fukikae.sqlite"
$parts = "words", "dictionary", "ytdlp", "pdf", "ffmpeg"
$old = "ffmpeg.exe", "ffprobe.exe", "yt-dlp.exe", "pdfium.dll", "dict.sqlite"

function Get-Release($tag) {
  $file = @{ setup = "*-setup.exe"; msi = "*.msi"; portable = "*-portable.zip" }[$Kind]
  gh release download $tag --repo $env:GITHUB_REPOSITORY --pattern $file --dir "files\$tag"
  if ($LASTEXITCODE) { throw "no $Kind in $tag" }
  Get-Item "files\$tag\*"
}

function Install-Release($tag) {
  $file = Get-Release $tag
  if ($Kind -eq "portable") {
    Expand-Archive $file "portable\$tag"
    return (Get-Item "portable\$tag\*").FullName
  }
  $run = if ($Kind -eq "setup") { Start-Process $file -ArgumentList "/S" -Wait -PassThru }
  else { Start-Process msiexec -ArgumentList "/i", "`"$file`"", "/qn", "/l*", "msi-$tag.log" -Wait -PassThru }
  if ($run.ExitCode) { Get-Content "msi-$tag.log" -Tail 40 -ErrorAction SilentlyContinue; throw "$tag did not install: $($run.ExitCode)" }
  # Called Fukikae up to 0.8 (ADR 0019); an update by setup.exe stays in that folder.
  $exe = "$env:LOCALAPPDATA", "$env:ProgramFiles" | ForEach-Object { Get-Item "$_\Torii\fukikae.exe", "$_\Fukikae\fukikae.exe" -ErrorAction SilentlyContinue }
  if (@($exe).Count -ne 1) { throw "expected one installed app, found: $exe" }
  $exe.DirectoryName
}

function Show-Files($dir) {
  Get-ChildItem -Recurse -File $dir | ForEach-Object { "{0,12:N0}  {1}" -f $_.Length, $_.FullName.Substring($dir.Length) } | Out-Host
}

function Save-Screen($name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $image.Save("$PWD\screen-$name.png")
}

# Runs the app until $until says it is done, then closes it.
function Use-App($dir, $name, $until) {
  $app = Start-Process (Get-Item "$dir\Torii.exe", "$dir\fukikae.exe" -ErrorAction SilentlyContinue | Select-Object -First 1) -PassThru
  $done = $false
  foreach ($i in 1..60) {
    Start-Sleep 5
    if ($app.HasExited) { Get-Content "$data\logs\*" | Out-Host; throw "$name closed with code $($app.ExitCode)" }
    if ($i -ge 2 -and (& $until)) { $done = $true; break }
  }
  Save-Screen $name
  Stop-Process $app
  $app.WaitForExit()
  Get-Content "$data\logs\*" | Out-Host
  if (-not $done) { Get-ChildItem -Recurse "$data\models" | Out-Host; throw "$name did not finish" }
}

if ($Kind -ne "portable") {
  $dir = Install-Release $From
  Use-App $dir "before" { Test-Path $library }
  Show-Files $dir
  python scripts/release_check_library.py seed $library
  if ($LASTEXITCODE) { exit 1 }
  # Paused in the old version: that covers the Models, not the Parts the new version needs.
  New-Item -Force -ItemType File "$data\models\auto.paused" | Out-Null
}

$dir = Install-Release $To
Show-Files $dir
if ($left = $old | Where-Object { Test-Path "$dir\$_" }) { throw "old files left: $left" }

# torii.log, or fukikae.log up to 0.8.
$log = "$data\logs\*.log"
# Parts the old version already fetched are not announced again by the new one.
$earlier = [string](Get-Content -Raw $log -ErrorAction SilentlyContinue)
Remove-Item $log -ErrorAction SilentlyContinue
Use-App $dir "after" {
  $text = $earlier + [string](Get-Content -Raw $log -ErrorAction SilentlyContinue)
  # Closed between the download and its line in the log, a Part only says "in use" at the next start.
  $wanted = $parts | ForEach-Object { "model $_ ready|$_ in use" }
  if ($Kind -eq "portable") { $wanted += "voice", "speech", "translation" | ForEach-Object { "model $_ ready" } }
  -not ($wanted | Where-Object { $text -notmatch $_ })
}
$text = $earlier + [string](Get-Content -Raw $log)
if ($text -notmatch "words in use" -or $text -notmatch "dictionary in use") { throw "a dictionary was not put to use" }

if ($Kind -ne "portable") {
  python scripts/release_check_library.py check $library
  if ($LASTEXITCODE) { exit 1 }
}
pip install --quiet pefile
python scripts/check_dlls.py $dir (Get-Item "$data\models\ffmpeg\*\bin").FullName "$data\models\ytdlp" "$data\models\pdf\bin"
if ($LASTEXITCODE) { exit 1 }

# A second start uses what is there and downloads nothing again.
$before = (Get-Item "$data\models\dictionary\jmdict.sqlite").LastWriteTime
Use-App $dir "again" { $true }
if ((Get-Item "$data\models\dictionary\jmdict.sqlite").LastWriteTime -ne $before) { throw "the dictionary was built twice" }
"$Kind works"
