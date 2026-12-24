# Win32 native file dialog driver for Save As / Open (#32770) owned by -ProcId.
# Works inside environments where UIAutomationClient cannot enumerate owned dialogs.
param([int]$ProcId, [string]$Mode = "inspect", [string]$Title = "", [string]$FilePath = "", [int]$TimeoutSec = 15)
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WinDlg {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  public const uint WM_SETTEXT = 0x000C;
  public const uint WM_CLOSE = 0x0010;
  public const uint BM_CLICK = 0x00F5;
  public static List<object[]> TopDialogs(uint pid) {
    var res = new List<object[]>();
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) {
        var t = new StringBuilder(256); var c = new StringBuilder(256);
        GetWindowText(h, t, 256); GetClassName(h, c, 256);
        if (c.ToString() == "#32770") res.Add(new object[] { h.ToInt64(), t.ToString() });
      }
      return true;
    }, IntPtr.Zero);
    return res;
  }
  public static List<object[]> Children(IntPtr dlg) {
    var res = new List<object[]>();
    EnumChildWindows(dlg, (h, l) => {
      var t = new StringBuilder(256); var c = new StringBuilder(256);
      GetWindowText(h, t, 256); GetClassName(h, c, 256);
      res.Add(new object[] { h.ToInt64(), c.ToString(), GetDlgCtrlID(h), t.ToString() });
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@
$deadline = (Get-Date).AddSeconds($TimeoutSec)
$dialogs = @()
while ((Get-Date) -lt $deadline) {
  $all = [WinDlg]::TopDialogs([uint32]$ProcId)
  $dialogs = @()
  foreach ($d in $all) {
    if ($d[1] -eq 'Location is not available') {
      [void][WinDlg]::PostMessage([IntPtr]$d[0], [WinDlg]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero)
      continue
    }
    if (-not $Title -or $d[1] -like "*$Title*") { $dialogs += ,$d }
  }
  if ($dialogs.Count -gt 0) { break }
  Start-Sleep -Milliseconds 300
}
if ($dialogs.Count -eq 0) {
  @{ found = $false; mode = $Mode; steps = @('no matching #32770 dialog') } | ConvertTo-Json -Compress
  exit 0
}
$dlg = [IntPtr]$dialogs[0][0]
$dlgTitle = $dialogs[0][1]
$res = [ordered]@{ found = $true; hwnd = $dialogs[0][0]; title = $dlgTitle; mode = $Mode; steps = @() }
Start-Sleep -Milliseconds 500
# Dismiss any late "Location is not available" popups
foreach ($d in [WinDlg]::TopDialogs([uint32]$ProcId)) {
  if ($d[1] -eq 'Location is not available') {
    [void][WinDlg]::PostMessage([IntPtr]$d[0], [WinDlg]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero)
    $res.steps += 'dismissed Location is not available'
  }
}
$children = [WinDlg]::Children($dlg)
if ($Mode -eq 'inspect') {
  $res.children = @($children | Where-Object { $_[1] -in @('Edit','Button','ComboBox','ComboBoxEx32') } | ForEach-Object { [pscustomobject]@{ hwnd=$_[0]; cls=$_[1]; id=$_[2]; text=$_[3] } })
  $res | ConvertTo-Json -Compress -Depth 4
  exit 0
}
if ($Mode -eq 'cancel') {
  $cancel = $children | Where-Object { $_[1] -eq 'Button' -and ($_[2] -eq 2 -or $_[3] -like '*Cancel*') } | Select-Object -First 1
  if ($cancel) { [void][WinDlg]::PostMessage([IntPtr]$cancel[0], [WinDlg]::BM_CLICK, [IntPtr]::Zero, [IntPtr]::Zero); $res.steps += "clicked Cancel id=$($cancel[2])" }
  else { [void][WinDlg]::PostMessage($dlg, [WinDlg]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero); $res.steps += 'posted WM_CLOSE' }
  $res | ConvertTo-Json -Compress
  exit 0
}
# Mode = fill
$edit = $children | Where-Object { $_[1] -eq 'Edit' -and ($_[2] -eq 1001 -or $_[2] -eq 1148) } | Select-Object -First 1
if (-not $edit) { $edit = $children | Where-Object { $_[1] -eq 'Edit' -and $_[2] -ne 41477 } | Select-Object -Last 1 }
$ok = $children | Where-Object { $_[1] -eq 'Button' -and ($_[2] -eq 1 -or $_[3] -in @('&Save','Save','&Open','Open')) } | Select-Object -First 1
if (-not $edit -or -not $ok) {
  $res.steps += "missing edit=$([bool]$edit) ok=$([bool]$ok)"
  $res | ConvertTo-Json -Compress
  exit 0
}
[void][WinDlg]::SendMessage([IntPtr]$edit[0], [WinDlg]::WM_SETTEXT, [IntPtr]::Zero, $FilePath)
$res.steps += "WM_SETTEXT id=$($edit[2]) -> $FilePath"
Start-Sleep -Milliseconds 300
[void][WinDlg]::PostMessage([IntPtr]$ok[0], [WinDlg]::BM_CLICK, [IntPtr]::Zero, [IntPtr]::Zero)
$res.steps += "BM_CLICK id=$($ok[2]) text=$($ok[3])"
$res | ConvertTo-Json -Compress
