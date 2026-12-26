# Installs, updates and uninstalls a pretend Torii with the real installer script, and takes
# pictures of its screens into installer-pictures\. For GitHub, or a Windows account without Torii:
# it stops where Torii has data. Run from the repository root, after `npm ci` in ui and
# scripts/prepare-release.sh.
$ErrorActionPreference = "Stop"
$app = "$env:LOCALAPPDATA\Torii"
$data = "$env:APPDATA\app.fukikae.desktop"
$webview = "$env:LOCALAPPDATA\app.fukikae.desktop"
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Fukikae" # its name up to 0.8, see installer.nsi
if ((Test-Path $app) -or (Test-Path $data) -or (Test-Path $webview) -or (Test-Path $key)) { throw "Torii is used on this account: not here" }

$release = "target\release"
if (Test-Path "$release\fukikae.exe") { throw "$release\fukikae.exe is there already: move it away first" }
New-Item -ItemType Directory -Force $release, ui\dist | Out-Null
# Any program that keeps running for a while when it is told to.
Copy-Item "$env:SystemRoot\System32\PING.EXE" "$release\fukikae.exe"
# With something to unpack, so that the screen with the bar stays long enough to be looked at.
$filler = New-Object byte[] 30MB
(New-Object Random).NextBytes($filler)
$end = [IO.File]::Open("$release\fukikae.exe", "Append")
$end.Write($filler, 0, $filler.Length); $end.Close()
Push-Location app
try {
  ..\ui\node_modules\.bin\tauri.cmd bundle --bundles nsis,msi --config tauri.release.conf.json
  if ($LASTEXITCODE -ne 0) { throw "the installer did not build" }
} finally { Pop-Location }
$setup = (Get-Item "$release\bundle\nsis\*_x64-setup.exe").FullName
$msi = (Get-Item "$release\bundle\msi\*.msi").FullName
$size = (Get-Item "$release\fukikae.exe").Length
Remove-Item "$release\fukikae.exe"
Write-Host ("Installer without Torii in it: {0:N0} KB" -f (((Get-Item $setup).Length - $filler.Length) / 1KB))

function Check($what, $holds) { if (-not $holds) { throw "WRONG: $what" }; Write-Host "ok: $what" }
function Quietly($program, $arguments) {
  $process = Start-Process $program $arguments -PassThru
  if (-not $process.WaitForExit(60000)) { $process.Kill(); throw "$program $arguments did not end" }
  $process.ExitCode
}
function Seed {
  New-Item -ItemType Directory -Force "$data\models\speech", "$webview\EBWebView" | Out-Null
  foreach ($file in "fukikae.sqlite", "fukikae.sqlite-wal", "models\speech\1") { Set-Content "$data\$file" "pretend" }
  # Up to 0.7 these came with the installer.
  foreach ($file in "ffmpeg.exe", "dict.sqlite", "onnxruntime.dll") { Set-Content "$app\$file" "pretend" }
}
function Gone($path) { -not (Test-Path -LiteralPath $path) }
function RunApp { Start-Process "$app\fukikae.exe" "-n 300 127.0.0.1" -WindowStyle Hidden -PassThru }

$shortcuts = "$([Environment]::GetFolderPath('Desktop'))\Torii.lnk", "$([Environment]::GetFolderPath('Programs'))\Torii.lnk"
function Shortcuts { @($shortcuts | Where-Object { Test-Path $_ }).Count }

Add-Type -AssemblyName System.Drawing, System.Windows.Forms
New-Item -ItemType Directory -Force installer-pictures | Out-Null
function Picture($name, $wait = 1500) {
  Start-Sleep -Milliseconds $wait
  $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bitmap = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
  $bitmap.Save("$PWD\installer-pictures\$name.png")
  $graphics.Dispose(); $bitmap.Dispose()
}
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Look {
  public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint which);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder name, int size);
  delegate bool Each(IntPtr window, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr nothing);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string name, string title);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int size);
  // The part the plugin draws, of whichever installer or uninstaller is open; the latter runs as another process.
  public static IntPtr Cover() {
    var found = IntPtr.Zero;
    EnumWindows((window, nothing) => { if (IsWindowVisible(window)) found = FindWindowExW(window, IntPtr.Zero, "FukikaeSetup", null); return found == IntPtr.Zero; }, IntPtr.Zero);
    return found;
  }
  static List<IntPtr> Pieces(IntPtr cover) {
    var all = new List<IntPtr>();
    for (var piece = GetWindow(cover, 5); piece != IntPtr.Zero; piece = GetWindow(piece, 2)) all.Add(piece);
    return all;
  }
  static string Text(IntPtr window) { var text = new StringBuilder(1024); GetWindowTextW(window, text, 1024); return text.ToString(); }
  public static string Reads(IntPtr cover) { return string.Join(" | ", Pieces(cover).ConvertAll(Text).ToArray()); }
  [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr window, uint message, IntPtr w, IntPtr l);
  // As the mouse does, on the first of the big buttons.
  public static void Click(IntPtr cover) { PostMessageW(GetDlgItem(cover, 100), 0xF5, IntPtr.Zero, IntPtr.Zero); }
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr window, int id);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  // In real pixels: PowerShell is told what it would be at 100%.
  public static int Width(IntPtr cover) {
    var before = SetThreadDpiAwarenessContext((IntPtr)(-4));
    Rect r; GetWindowRect(cover, out r);
    SetThreadDpiAwarenessContext(before);
    return r.Right - r.Left;
  }
  // Texts and buttons that lie over each other or reach out of the window.
  public static string[] Misplaced(IntPtr cover) {
    var wrong = new List<string>(); var pieces = Pieces(cover); Rect whole; GetWindowRect(cover, out whole);
    for (int i = 0; i < pieces.Count; i++) {
      Rect a; GetWindowRect(pieces[i], out a);
      if (a.Left < whole.Left || a.Top < whole.Top || a.Right > whole.Right || a.Bottom > whole.Bottom) wrong.Add(Text(pieces[i]) + " reaches out");
      for (int j = i + 1; j < pieces.Count; j++) {
        Rect b; GetWindowRect(pieces[j], out b);
        if (a.Left < b.Right && b.Left < a.Right && a.Top < b.Bottom && b.Top < a.Bottom) wrong.Add(Text(pieces[i]) + " over " + Text(pieces[j]));
      }
    }
    return wrong.ToArray();
  }
  // What of NSIS shows in the window beside the one the plugin draws.
  public static string[] Beside(IntPtr window) {
    var found = new List<string>(); Rect whole; GetWindowRect(window, out whole);
    for (var child = GetWindow(window, 5); child != IntPtr.Zero; child = GetWindow(child, 2)) {
      var name = new StringBuilder(64); GetClassNameW(child, name, 64);
      Rect r; GetWindowRect(child, out r);
      bool inside = r.Left < whole.Right && r.Right > whole.Left && r.Top < whole.Bottom && r.Bottom > whole.Top;
      if (name.ToString() != "FukikaeSetup" && inside && IsWindowVisible(child)) found.Add(name.ToString());
    }
    return found.ToArray();
  }
}
"@
# Runs it to its end, looking at its window all the while. Leaves its exit code and what showed.
function Watch($program, $arguments, $picture) {
  $process = Start-Process $program $arguments -PassThru
  $null = $process.Handle # or its exit code is lost
  $looks = 0; $beside = @(); $until = (Get-Date).AddSeconds(60)
  while (-not $process.HasExited) {
    if ((Get-Date) -gt $until) { $process.Kill(); throw "$program $arguments did not end" }
    $process.Refresh()
    if ($process.MainWindowHandle -ne [IntPtr]::Zero) {
      $beside += [Look]::Beside($process.MainWindowHandle)
      if (++$looks -eq 5) { Picture $picture 0 }
    }
    Start-Sleep -Milliseconds 20
  }
  @{ code = $process.ExitCode; looks = $looks; beside = @($beside | Select-Object -Unique) }
}
function Ended($process) { $process.WaitForExit(15000) }
# The last screen comes a moment after the program is listed.
function WaitForInstall { foreach ($i in 1..60) { Start-Sleep 1; if ((Test-Path "$app\fukikae.exe") -and (Test-Path $key)) { break } }; Start-Sleep 3 }
function Press($keys) { [System.Windows.Forms.SendKeys]::SendWait($keys) }

# Waits for the screen that says this, keeps a picture of it and looks whether everything has its place.
function Reads($pattern, $picture, $seconds = 30) {
  $until = (Get-Date).AddSeconds($seconds); $text = ""
  do {
    Start-Sleep -Milliseconds 200
    $cover = [Look]::Cover()
    if ($cover -ne [IntPtr]::Zero) { $text = [Look]::Reads($cover) }
  } until ($text -match $pattern -or (Get-Date) -gt $until)
  Picture $picture 500
  Check "$picture reads '$pattern': $text" ($text -match $pattern)
  $wrong = [Look]::Misplaced($cover)
  Check "with everything in its place $($wrong -join '; ')" ($wrong.Count -eq 0)
}

# Over Fukikae, its name up to 0.8 (ADR 0019), as published. One app is left, under the new name.
gh release download v0.8.0 --repo $env:GITHUB_REPOSITORY --pattern "*-setup.exe" --pattern "*.msi" --dir "$env:TEMP\old"
if ($LASTEXITCODE) { throw "no older version to update" }
$oldSetup = (Get-Item "$env:TEMP\old\*-setup.exe").FullName
$oldMsi = (Get-Item "$env:TEMP\old\*.msi").FullName
$oldApp = "$env:LOCALAPPDATA\Fukikae"
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
function Names {
  @(Get-ItemProperty "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
      Where-Object { $_.PSObject.Properties["DisplayName"] -and $_.DisplayName -in "Fukikae", "Torii" } | ForEach-Object DisplayName) -join ","
}
function Links {
  $places = "Desktop", "Programs", "CommonDesktopDirectory", "CommonPrograms" | ForEach-Object { [Environment]::GetFolderPath($_) }
  (@($places | ForEach-Object { Get-ChildItem -Recurse $_ -Include "Fukikae.lnk", "Torii.lnk" } | ForEach-Object BaseName) | Sort-Object) -join ","
}
Check "the old setup.exe installs" ((Quietly $oldSetup "/S") -eq 0)
Check "as Fukikae: $(Names), $(Links)" (((Names) -eq "Fukikae") -and ((Links) -eq "Fukikae,Fukikae"))
$ended = Quietly $setup "/S"
Check "updates it, ending with $ended" ($ended -eq 0)
Check "to Torii alone: $(Names), $(Links)" (((Names) -eq "Torii") -and ((Links) -eq "Torii,Torii"))
Check "in the folder it was in" ((Test-Path "$oldApp\msvcp140.dll") -and (Gone $app) -and (Get-Item "$oldApp\fukikae.exe").Length -eq $size)
if (-not (Test-Path $run)) { New-Item -Force $run | Out-Null }
Set-ItemProperty $run "Fukikae" "`"$oldApp\fukikae.exe`" --hidden"
Quietly "$oldApp\uninstall.exe" "/S _?=$oldApp" | Out-Null
Check "and uninstalls: $(Names), $(Links)" (((Names) -eq "") -and ((Links) -eq "") -and (Gone "$oldApp\fukikae.exe"))
Check "with its start with Windows" (-not (Get-ItemProperty $run).PSObject.Properties["Fukikae"])
Remove-Item -Recurse $oldApp -ErrorAction SilentlyContinue
Remove-Item -Recurse "HKCU:\Software\thuo-huynh" # or the .msi goes where setup.exe was

Check "the old .msi installs" ((Quietly msiexec "/i `"$oldMsi`" /qn") -eq 0)
Check "as Fukikae: $(Names), $(Links)" (((Names) -eq "Fukikae") -and ((Links) -eq "Fukikae,Fukikae"))
Check "the new .msi updates it" ((Quietly msiexec "/i `"$msi`" /qn") -eq 0)
Check "to Torii alone: $(Names), $(Links)" (((Names) -eq "Torii") -and ((Links) -eq "Torii,Torii"))
Check "and its folder is gone" ((Gone "$env:ProgramFiles\Fukikae") -and (Test-Path "$env:ProgramFiles\Torii\fukikae.exe"))
Check "the .msi uninstalls" ((Quietly msiexec "/x `"$msi`" /qn") -eq 0)

Check "the old .msi installs again" ((Quietly msiexec "/i `"$oldMsi`" /qn") -eq 0)
Check "setup.exe takes its place" ((Quietly $setup "/P") -eq 0)
Check "as Torii alone: $(Names), $(Links)" (((Names) -eq "Torii") -and (Gone "$env:ProgramFiles\Fukikae\fukikae.exe") -and (Test-Path "$app\fukikae.exe") -and ((Links) -notmatch "Fukikae"))
Quietly "$app\uninstall.exe" "/S _?=$app" | Out-Null
Remove-Item -Recurse $app -ErrorAction SilentlyContinue

# Without a window.
Check "installs with /S" ((Quietly $setup "/S") -eq 0)
Check "Torii is there" (Test-Path "$app\fukikae.exe")
Check "with both shortcuts" ((Shortcuts) -eq 2)
Check "Windows lists it" ((Get-ItemProperty $key).DisplayName -eq "Torii")
Seed
$running = RunApp
Start-Sleep 1
$update = Watch $setup "/P /UPDATE" "0-update" # as Torii itself starts it
Check "updates with /P /UPDATE" ($update.code -eq 0)
Check "its window was looked at ($($update.looks) times)" ($update.looks -ge 5)
Check "with nothing of NSIS in it: $($update.beside)" ($update.beside.Count -eq 0)
Check "and closed the running Torii for it" $running.HasExited
Check "and took away what older versions brought" ((Gone "$app\ffmpeg.exe") -and (Gone "$app\dict.sqlite") -and (Gone "$app\onnxruntime.dll"))
Check "with the DLLs beside it" (Test-Path "$app\msvcp140.dll")
Copy-Item "$app\uninstall.exe" "$env:TEMP\fukikae-uninstall.exe"
Quietly "$env:TEMP\fukikae-uninstall.exe" "/S /UPDATE /DELETEAPPDATA _?=$app" | Out-Null
Check "/UPDATE never deletes data" ((Test-Path "$data\fukikae.sqlite") -and (Gone "$app\fukikae.exe"))
Check "installs again" ((Quietly $setup "/S") -eq 0)
Copy-Item "$app\uninstall.exe" "$env:TEMP\fukikae-uninstall.exe"
Quietly "$env:TEMP\fukikae-uninstall.exe" "/S _?=$app" | Out-Null
Check "uninstalling keeps the data" ((Test-Path "$data\fukikae.sqlite") -and (Gone "$app\fukikae.exe") -and (Gone $key))
Check "and takes the shortcuts away" ((Shortcuts) -eq 0)

# As someone at the screen: in Vietnamese and dark here, in English and light the rest of the time.
$mode = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"
if (-not (Test-Path $mode)) { New-Item -Force $mode | Out-Null }
Set-ItemProperty $mode AppsUseLightTheme 0 -Type DWord
$window = Start-Process $setup "/LANG=1066" -PassThru
Start-Sleep 3
Picture "1-start"
Press "{ENTER}"
WaitForInstall
Picture "2-done"
Press "{TAB}"; Press "{ESC}"
Check "Esc closes the last screen" (Ended $window)
Check "installed from its window" (Test-Path "$app\fukikae.exe")
$running = RunApp
$window = Start-Process $setup "/LANG=1066" -PassThru
Start-Sleep 3
Picture "3-same-version"
Press "{ENTER}"
Picture "4-app-is-open"
Check "asks before it closes Torii" (-not $running.HasExited)
Press "{ENTER}"
Start-Sleep 8
Check "closes Torii then" $running.HasExited
Picture "5-done-again"
Press "+{TAB}"; Press " "; Press "+{TAB}"; Press "{ENTER}"
Check "Enter on a box finishes" (Ended $window)
Start-Process "$app\uninstall.exe" "/LANG=1066"
Start-Sleep 4
Picture "6-uninstall"
Press "+{TAB}"; Press " "
Picture "7-delete-data"
Press "{TAB}"; Press "{ENTER}"
Start-Sleep 5
Picture "8-uninstalled"
Press "{ENTER}"
Check "the data is deleted" ((Gone $data) -and (Gone $webview))
Check "and the program" ((Gone $app) -and (Gone $key))
Check "no shortcut is left" ((Shortcuts) -eq 0)
Set-ItemProperty $mode AppsUseLightTheme 1 -Type DWord

# What a learner with another version, or in trouble, sees, in both languages. In the patterns a dot
# stands for a Vietnamese letter: PowerShell reads this file as ANSI.
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
$desktop = $shortcuts[0]
$version = (Get-Content app\tauri.conf.json -Raw | ConvertFrom-Json).version
function Pretend($other) { Set-ItemProperty $key DisplayVersion $other }
function Version { (Get-ItemProperty $key).DisplayVersion }
Check "installs before the rest" ((Quietly $setup "/S") -eq 0)
Seed
Remove-Item $desktop
Pretend "0.1.0"
Check "updates with /S" (((Quietly $setup "/S") -eq 0) -and ((Version) -eq $version))
Check "without the desktop shortcut someone deleted" (Gone $desktop)
foreach ($language in 1033, 1066) {
  Pretend "0.1.0"
  $running = RunApp
  $window = Start-Process $setup "/LANG=$language" -PassThru
  Reads "0\.1\.0.*$([regex]::Escape($version))" "$language-update"
  Press "{ENTER}"
  Reads "has to close|C.n ..ng" "$language-open"
  Press "{TAB}"; Press "{ENTER}"
  Reads "0\.1\.0" "$language-back"
  Check "going back leaves Torii open" (-not $running.HasExited)
  Press "{ENTER}"
  Reads "has to close|C.n ..ng" "$language-open-again"
  Press "{ENTER}"
  Reads "is ready|c.i xong" "$language-updated"
  Press "{ENTER}"
  Check "finishes the update" ((Ended $window) -and $running.HasExited -and ((Version) -eq $version))
  Check "with the data and without the deleted shortcut" ((Test-Path "$data\fukikae.sqlite") -and (Gone $desktop))

  Pretend "99.0.0"
  $window = Start-Process $setup "/LANG=$language" -PassThru
  Reads "99\.0\.0" "$language-older"
  Press "{TAB}"; Press "{ENTER}"
  Check "cancelling keeps the newer version" ((Ended $window) -and ((Version) -eq "99.0.0"))
  Pretend $version

  # A file that another program holds.
  $held = [IO.File]::Open("$app\msvcp140.dll", "Open", "Read", "None")
  $window = Start-Process $setup "/LANG=$language" -PassThru
  Reads "already has|..y n.y .. c" "$language-same"
  Press "{ENTER}"
  Reads "Could not write|Kh.ng ghi" "$language-failed"
  $held.Close()
  if ($language -eq 1033) { Press "{ENTER}" } else { [Look]::Click([Look]::Cover()) }
  Check "the one that failed ends" (Ended $window)
  Reads "already has|..y n.y .. c" "$language-again"
  Press "{ENTER}"
  Reads "is ready|c.i xong" "$language-worked"
  Press "{ESC}"
  Start-Sleep 2

  if (-not (Test-Path $run)) { New-Item -Force $run | Out-Null }
  Set-ItemProperty $run "Torii" "`"$app\fukikae.exe`" --hidden"
  Start-Process "$app\uninstall.exe" "/LANG=$language"
  Reads "never touched|kh.ng bao gi" "$language-uninstall"
  Press "{ENTER}"
  Reads "still on this|v.n c.n" "$language-kept"
  Press "{ENTER}"
  Check "the data is kept" ((Test-Path "$data\fukikae.sqlite") -and (Test-Path "$webview\EBWebView") -and (Gone "$app\fukikae.exe") -and (Gone $key))
  Check "and it no longer starts with Windows" (-not (Get-ItemProperty $run).PSObject.Properties["Torii"])
  Start-Sleep 2
  Check "installs again after it" ((Quietly $setup "/S") -eq 0)

  $held = [IO.File]::Open("$data\fukikae.sqlite", "Open", "Read", "None")
  Start-Process "$app\uninstall.exe" "/LANG=$language"
  Reads "never touched|kh.ng bao gi" "$language-uninstall-all"
  Press "+{TAB}"; Press " "; Press "{TAB}"; Press "{ENTER}"
  Reads "app\.fukikae\.desktop" "$language-partly"
  Press "{ENTER}"
  $held.Close()
  Start-Sleep 2
  Check "installs once more" ((Quietly $setup "/S") -eq 0)
  Seed
  Remove-Item $desktop
}
Copy-Item "$app\uninstall.exe" "$env:TEMP\fukikae-uninstall.exe"
Quietly "$env:TEMP\fukikae-uninstall.exe" "/S /DELETEAPPDATA _?=$app" | Out-Null
Remove-Item -Recurse -Force $app -ErrorAction SilentlyContinue # what Seed put there
Check "/S /DELETEAPPDATA deletes everything" ((Gone $data) -and (Gone $webview) -and (Gone $app) -and (Gone $key))

# Into a folder of one's own.
Check "installs with /D=" ((Quietly $setup "/S /D=$env:TEMP\Elsewhere\Torii") -eq 0)
Check "there" ((Test-Path "$env:TEMP\Elsewhere\Torii\fukikae.exe") -and (Gone $app))
Quietly "$env:TEMP\Elsewhere\Torii\uninstall.exe" "/S _?=$env:TEMP\Elsewhere\Torii" | Out-Null

# Over the one of the .msi, which Windows lists as another program.
function Listed {
  @(Get-ItemProperty "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
      Where-Object { $_.PSObject.Properties["DisplayName"] -and $_.DisplayName -eq "Torii" }).Count
}
Check "the .msi installs" ((Quietly msiexec "/i `"$msi`" /qn") -eq 0)
Check "Windows lists one" ((Listed) -eq 1)
# In the theme Pastel, as the app leaves it (app/src/installer_look.rs).
function Wear($mode) {
  New-Item -ItemType Directory -Force $data | Out-Null
  Set-Content "$data\installer-theme.ini" @(
    "[fukikae]", "mode=$mode",
    "[dark]", "background=#2E3440", "surface=#353C4A", "text=#ECEFF4", "muted=#C1C7D3", "accent=#88C0D0", "onAccent=#10191C", "glow1=#3C5260", "glow2=#384660",
    "[light]", "background=#F5F1FA", "surface=#FFFFFF", "text=#241F33", "muted=#595270", "accent=#6A4BC4", "onAccent=#FFFFFF", "glow1=#D4C2F7", "glow2=#F4D0E4")
}
# Whether that colour is in the middle of the picture, where no glow reaches.
function Shows($name, $colour) {
  $bitmap = [System.Drawing.Bitmap]::FromFile("$PWD\installer-pictures\$name.png")
  $wanted = [System.Drawing.ColorTranslator]::FromHtml($colour).ToArgb(); $found = 0
  foreach ($x in -100..100) { foreach ($y in -60..60) { if ($bitmap.GetPixel($bitmap.Width / 2 + $x, $bitmap.Height / 2 + $y).ToArgb() -eq $wanted) { $found++ } } }
  $bitmap.Dispose(); $found -gt 100
}
Wear "light"
$window = Start-Process $setup -PassThru
Start-Sleep 3
Picture "9-over-the-msi"
Check "in the theme of the app" (Shows "9-over-the-msi" "#F5F1FA")
Press "{ENTER}"
WaitForInstall
Picture "10-over-the-msi-done"
Press "{ESC}"
Check "Esc closes it here too" (Ended $window)
Check "installed over the .msi" (Test-Path "$app\fukikae.exe")
Check "and only one is left" (((Listed) -eq 1) -and (Gone "$env:ProgramFiles\Torii\fukikae.exe"))
Wear "dark"
$window = Start-Process $setup -PassThru
Start-Sleep 3
Picture "11-dark-theme"
Press "{ESC}"
Check "dark where Windows is light, as in the app" (Shows "11-dark-theme" "#2E3440")
Check "and closes" (Ended $window)

# On a screen where Windows makes everything larger.
foreach ($scale in 125, 150) {
  .\scripts\windows-screen.ps1 -Width 1920 -Height 1080 -Scale $scale
  $window = Start-Process $setup "/LANG=1066" -PassThru
  Reads "." "scale-$scale"
  $width = [Look]::Width([Look]::Cover())
  Check "drawn larger, at $scale% ($width)" ([Math]::Abs($width - 540 * $scale / 100) -le 2)
  Press "{ESC}"
  Check "and closes" (Ended $window)
}
.\scripts\windows-screen.ps1 -Width 1024 -Height 768 -Scale 100

# On a computer without WebView2: first without a network, then with one.
Quietly "$app\uninstall.exe" "/S _?=$app" | Out-Null
$webview2 = "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
$tool = Get-Item "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application\*\Installer\setup.exe" | Select-Object -First 1
$ended = Quietly $tool.FullName "--uninstall --msedgewebview --system-level --verbose-logging --force-uninstall"
Write-Host "WebView2 uninstall ended with $ended"
$own = "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
foreach ($place in $webview2, $own) {
  Write-Host "$place said: $((Get-ItemProperty $place -ErrorAction SilentlyContinue).pv)"
  Remove-ItemProperty $place pv -ErrorAction SilentlyContinue
}
# Not through the file `hosts`: Windows does not look there for Microsoft's own addresses.
Set-NetFirewallProfile -All -Enabled True
New-NetFirewallRule -DisplayName "No network for the installer" -Direction Outbound -Program $setup -Action Block | Out-Null
$window = Start-Process $setup "/LANG=1033" -PassThru
Reads "Install" "webview-start"
Press "{ENTER}"
Reads "WebView2 could not be downloaded" "webview-offline" 60
Remove-NetFirewallRule -DisplayName "No network for the installer"
Press "{ENTER}"
Check "the one without a network ends" (Ended $window)
Reads "Install" "webview-again"
Press "{ENTER}"
Reads "Installing WebView2" "webview-installing"
Reads "Torii is ready" "webview-done" 300
Press "{ESC}"
Check "WebView2 is there" ([bool](Get-ItemProperty $webview2 -ErrorAction SilentlyContinue).pv -or [bool](Get-ItemProperty $own -ErrorAction SilentlyContinue).pv)
