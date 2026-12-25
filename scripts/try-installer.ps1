# Installs, updates and uninstalls a pretend Fukikae with the real installer script, and takes
# pictures of its screens into installer-pictures\. For GitHub, or a Windows account without Fukikae:
# it stops where Fukikae has data. Run from the repository root, after `npm ci` in ui and
# scripts/prepare-release.sh.
$ErrorActionPreference = "Stop"
$app = "$env:LOCALAPPDATA\Fukikae"
$data = "$env:APPDATA\app.fukikae.desktop"
$webview = "$env:LOCALAPPDATA\app.fukikae.desktop"
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Fukikae"
if ((Test-Path $app) -or (Test-Path $data) -or (Test-Path $webview) -or (Test-Path $key)) { throw "Fukikae is used on this account: not here" }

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
Remove-Item "$release\fukikae.exe"
Write-Host ("Installer without Fukikae in it: {0:N0} KB" -f (((Get-Item $setup).Length - $filler.Length) / 1KB))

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

$shortcuts = "$([Environment]::GetFolderPath('Desktop'))\Fukikae.lnk", "$([Environment]::GetFolderPath('Programs'))\Fukikae.lnk"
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

# Without a window.
Check "installs with /S" ((Quietly $setup "/S") -eq 0)
Check "Fukikae is there" (Test-Path "$app\fukikae.exe")
Check "with both shortcuts" ((Shortcuts) -eq 2)
Check "Windows lists it" ((Get-ItemProperty $key).DisplayName -eq "Fukikae")
Seed
$running = RunApp
Start-Sleep 1
$update = Watch $setup "/P /UPDATE" "0-update" # as Fukikae itself starts it
Check "updates with /P /UPDATE" ($update.code -eq 0)
Check "its window was looked at ($($update.looks) times)" ($update.looks -ge 5)
Check "with nothing of NSIS in it: $($update.beside)" ($update.beside.Count -eq 0)
Check "and closed the running Fukikae for it" $running.HasExited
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
Check "asks before it closes Fukikae" (-not $running.HasExited)
Press "{ENTER}"
Start-Sleep 8
Check "closes Fukikae then" $running.HasExited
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

# Into a folder of one's own.
Check "installs with /D=" ((Quietly $setup "/S /D=$env:TEMP\Elsewhere\Fukikae") -eq 0)
Check "there" ((Test-Path "$env:TEMP\Elsewhere\Fukikae\fukikae.exe") -and (Gone $app))
Quietly "$env:TEMP\Elsewhere\Fukikae\uninstall.exe" "/S _?=$env:TEMP\Elsewhere\Fukikae" | Out-Null

# Over the one of the .msi, which Windows lists as another program.
function Listed {
  @(Get-ItemProperty "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
      Where-Object { $_.PSObject.Properties["DisplayName"] -and $_.DisplayName -eq "Fukikae" }).Count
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
Check "and only one is left" (((Listed) -eq 1) -and (Gone "$env:ProgramFiles\Fukikae\fukikae.exe"))
Wear "dark"
$window = Start-Process $setup -PassThru
Start-Sleep 3
Picture "11-dark-theme"
Press "{ESC}"
Check "dark where Windows is light, as in the app" (Shows "11-dark-theme" "#2E3440")
Check "and closes" (Ended $window)
