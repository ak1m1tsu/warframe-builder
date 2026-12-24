# Lists visible top-level windows owned by a process id (JSON). Optional -Resize WxH to call SetWindowPos on the main window.
param([int]$ProcId, [string]$Resize = "")
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WinEnum {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr wParam, ref MINMAXINFO lParam);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MINMAXINFO { public POINT ptReserved, ptMaxSize, ptMaxPosition, ptMinTrackSize, ptMaxTrackSize; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static int[] GetMinTrackSize(IntPtr h) {
    MINMAXINFO mmi = new MINMAXINFO();
    SendMessage(h, 0x0024, IntPtr.Zero, ref mmi);
    return new int[] { mmi.ptMinTrackSize.X, mmi.ptMinTrackSize.Y };
  }
  public static List<object[]> ForPid(uint pid) {
    var res = new List<object[]>();
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) {
        var t = new StringBuilder(256); var c = new StringBuilder(256);
        GetWindowText(h, t, 256); GetClassName(h, c, 256);
        RECT r; GetWindowRect(h, out r);
        res.Add(new object[] { h.ToInt64(), t.ToString(), c.ToString(), r.R - r.L, r.B - r.T, GetDpiForWindow(h) });
      }
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@
if ($Resize) {
  $wh = $Resize.Split('x'); 
  foreach ($w in [WinEnum]::ForPid($ProcId)) { if ($w[2] -like 'Tauri Window*' -or $w[1] -eq 'Warframe Builder') { [void][WinEnum]::SetWindowPos([IntPtr]$w[0], [IntPtr]::Zero, 50, 50, [int]$wh[0], [int]$wh[1], 0x0004) } }
  Start-Sleep -Milliseconds 500
}
$out = foreach ($w in [WinEnum]::ForPid($ProcId)) { $mt = [WinEnum]::GetMinTrackSize([IntPtr]$w[0]); [pscustomobject]@{ hwnd = $w[0]; title = $w[1]; class = $w[2]; width = $w[3]; height = $w[4]; dpi = $w[5]; minTrackW = $mt[0]; minTrackH = $mt[1] } }
@($out) | ConvertTo-Json -Compress
