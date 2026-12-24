# Drives a native common file dialog (Save As / Open) owned by process -ProcId using UI Automation.
# -Mode fill  : set File name edit to -Path then click default button (Save/Open)
# -Mode cancel: click Cancel
# Prints one JSON line describing what happened.
param([int]$ProcId, [string]$Mode = "fill", [string]$Path = "", [int]$TimeoutSec = 20)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$ae = [System.Windows.Automation.AutomationElement]
$tf = [System.Windows.Automation.TreeScope]
$res = [ordered]@{ found = $false; title = $null; mode = $Mode; steps = @() }
$deadline = (Get-Date).AddSeconds($TimeoutSec)
$dlg = $null
while ((Get-Date) -lt $deadline -and -not $dlg) {
  $cond = New-Object System.Windows.Automation.PropertyCondition($ae::ProcessIdProperty, $ProcId)
  $wins = $ae::RootElement.FindAll($tf::Children, $cond)
  foreach ($w in $wins) {
    if ($w.Current.ClassName -eq '#32770') { $dlg = $w; break }
  }
  if (-not $dlg) { Start-Sleep -Milliseconds 300 }
}
if (-not $dlg) { $res.steps += 'no dialog window found'; $res | ConvertTo-Json -Compress; exit 0 }
$res.found = $true
$res.title = $dlg.Current.Name
Start-Sleep -Milliseconds 800
function Find-ByName($root, $type, $name) {
  $c1 = New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty, $type)
  $all = $root.FindAll($tf::Descendants, $c1)
  foreach ($e in $all) { if ($e.Current.Name -like $name) { return $e } }
  return $null
}
if ($Mode -eq 'cancel') {
  $btn = Find-ByName $dlg ([System.Windows.Automation.ControlType]::Button) 'Cancel*'
  if ($btn) { ($btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke(); $res.steps += 'cancel clicked' } else { $res.steps += 'cancel button not found' }
} else {
  $edit = $null
  $c = New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  foreach ($e in $dlg.FindAll($tf::Descendants, $c)) {
    if ($e.Current.Name -like 'File name*' -or $e.Current.AutomationId -eq '1001') { $edit = $e; break }
  }
  if (-not $edit) {
    # combo box with embedded edit
    $cb = Find-ByName $dlg ([System.Windows.Automation.ControlType]::ComboBox) 'File name*'
    if ($cb) { $edit = $cb.FindFirst($tf::Descendants, $c) }
  }
  if (-not $edit) { $res.steps += 'file name edit not found'; $res | ConvertTo-Json -Compress; exit 0 }
  $vp = $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  $vp.SetValue($Path)
  $res.steps += "set file name: $Path"
  Start-Sleep -Milliseconds 400
  $btn = $null
  foreach ($n in @('Save', 'Open')) {
    $btn = Find-ByName $dlg ([System.Windows.Automation.ControlType]::Button) "$n"
    if ($btn) { break }
  }
  if ($btn) { ($btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke(); $res.steps += "clicked $($btn.Current.Name)" } else { $res.steps += 'default button not found' }
}
$res | ConvertTo-Json -Compress
