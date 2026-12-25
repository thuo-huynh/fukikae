# Gives the first screen of this computer a size and a scale, as in Windows' display settings. For the
# try-outs on GitHub, whose screen is small and at 100 %.
param([int]$Width, [int]$Height, [int]$Scale)
$ErrorActionPreference = "Stop"
if (-not ("ScreenSetup" -as [type])) {
  Add-Type @"
using System; using System.Runtime.InteropServices;
public static class ScreenSetup {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Mode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Device;
    public short Spec, Driver, Size, Extra; public int Fields, X, Y, Orientation, Fixed;
    public short Color, Duplex, YRes, TT, Collate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form;
    public short LogPixels; public int Bits, Width, Height, Flags, Frequency, A, B, C, D, E, F, G, H;
  }
  [StructLayout(LayoutKind.Sequential)] struct At { public int X, Y; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string device, int which, ref Mode mode);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsW(ref Mode mode, int flags);
  [DllImport("user32.dll")] static extern bool SystemParametersInfoW(uint action, int value, IntPtr data, uint flags);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(At at, uint flags);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int kind, out uint x, out uint y);
  public static int Resize(int width, int height) {
    var mode = new Mode(); mode.Size = (short)Marshal.SizeOf(typeof(Mode));
    EnumDisplaySettingsW(null, -1, ref mode);
    mode.Width = width; mode.Height = height; mode.Fields = 0x180000;
    return ChangeDisplaySettingsW(ref mode, 0);
  }
  // Counted in steps from the scale Windows recommends for the screen.
  public static bool Step(int steps) { return SystemParametersInfoW(0x9F, steps, IntPtr.Zero, 1); }
  public static int Scale() {
    var before = SetThreadDpiAwarenessContext((IntPtr)(-4));
    uint x, y; GetDpiForMonitor(MonitorFromPoint(new At(), 1), 0, out x, out y);
    SetThreadDpiAwarenessContext(before);
    return (int)(x * 100 / 96);
  }
}
"@
}
$answer = [ScreenSetup]::Resize($Width, $Height)
if ($answer -ne 0) { throw "Windows did not take ${Width}x${Height}: $answer" }
Start-Sleep 1
foreach ($step in 0, 1, 2, 3, -1, -2) {
  [ScreenSetup]::Step($step) | Out-Null
  Start-Sleep 1
  if ([ScreenSetup]::Scale() -eq $Scale) { Write-Host "ok: the screen is ${Width}x${Height} at $Scale%"; return }
}
throw "no way to $Scale%, it is $([ScreenSetup]::Scale())%"
