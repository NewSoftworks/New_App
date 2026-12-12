$ErrorActionPreference = 'Stop'
$assemblies = 'System.Drawing', 'System.Windows.Forms', 'System.Web.Extensions', 'UIAutomationClient', 'UIAutomationTypes', 'WindowsBase'
Add-Type -AssemblyName ($assemblies + 'System.Security' + 'System.Runtime.WindowsRuntime')
Add-Type -ReferencedAssemblies $assemblies -Path (Get-ChildItem "$Folder\*.cs").FullName

$hwnd = [IntPtr]::Zero
while ($hwnd -eq [IntPtr]::Zero) { $hwnd = [AppWindow]::Find($AppPid, $Title); if ($hwnd -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 100 } }

function Send($text) { [Console]::Out.WriteLine($text); [Console]::Out.Flush() }
function To-Base64($value) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $value -Compress -Depth 4))) }
function From-Base64($text) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($text)) | ConvertFrom-Json }

$UIA = [Windows.Automation.AutomationElement]
$clickable = 'Button','Edit','Hyperlink','MenuItem','ListItem','TabItem','CheckBox','RadioButton','ComboBox','TreeItem','SplitButton','Document'
function New-ElementFilter($types) {
  $byType = foreach ($type in $types) {
    New-Object Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, [Windows.Automation.ControlType]::$type)
  }
  $visible = New-Object Windows.Automation.PropertyCondition($UIA::IsOffscreenProperty, $false)
  New-Object Windows.Automation.AndCondition($visible, (New-Object Windows.Automation.OrCondition([Windows.Automation.Condition[]]$byType)))
}
$clickableFilter = New-ElementFilter $clickable
$textFilter = New-ElementFilter ($clickable + 'Text')
$cache = New-Object Windows.Automation.CacheRequest
$cache.AutomationElementMode = [Windows.Automation.AutomationElementMode]::None
foreach ($property in $UIA::NameProperty, $UIA::ControlTypeProperty, $UIA::BoundingRectangleProperty) { $cache.Add($property) }

function Get-ScreenElements($withText) {
  $front = $UIA::FromHandle([Input]::GetForegroundWindow())
  $window = $front.Current
  $filter = if ($withText) { $textFilter } else { $clickableFilter }
  $using = $cache.Activate()
  try { $all = $front.FindAll([Windows.Automation.TreeScope]::Descendants, $filter) } finally { $using.Dispose() }

  $found = New-Object Collections.ArrayList
  foreach ($el in $all) {
    $info = $el.Cached
    $type = $info.ControlType.ProgrammaticName.Substring(12)
    if (-not $info.Name -and $type -ne 'Edit') { continue }
    $box = $info.BoundingRectangle
    if ($box.IsEmpty -or $box.Width -lt 2 -or $box.Height -lt 2) { continue }
    $x = [int]($box.X + $box.Width / 2); $y = [int]($box.Y + $box.Height / 2)
    if (-not $window.BoundingRectangle.Contains($x, $y)) { continue }
    [void]$found.Add([ordered]@{ name = $info.Name; type = $type; x = $x; y = $y })
    if ($found.Count -ge 400) { break }
  }
  [ordered]@{ window = $window.Name; elements = $found.ToArray() }
}

$asTask = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-Result($operation, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait(4000)) { throw 'The player is not answering' }
  $task.Result
}

$players = $null
function Invoke-Media($action) {
  $manager = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $details = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
  if (-not $script:players) { $script:players = Wait-Result ($manager::RequestAsync()) $manager }
  $player = $script:players.GetCurrentSession()
  if (-not $player) { return $null }
  $change = switch ($action) {
    'play'     { $player.TryPlayAsync() }
    'pause'    { $player.TryPauseAsync() }
    'next'     { $player.TrySkipNextAsync() }
    'previous' { $player.TrySkipPreviousAsync() }
  }
  if ($change) { [void](Wait-Result $change ([bool])); Start-Sleep -Milliseconds 700 }
  $song = Wait-Result ($player.TryGetMediaPropertiesAsync()) $details
  [ordered]@{ title = $song.Title; artist = $song.Artist; album = $song.AlbumTitle; app = $player.SourceAppUserModelId
              playing = "$($player.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing' }
}

function Protect-Text($text) {
  [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($text), $null, 'CurrentUser'))
}
function Unprotect-Text($text) {
  [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($text), $null, 'CurrentUser'))
}

function Start-Request($id, $command, $options) {
  switch ($command) {
    'send'       { $headers = New-Object 'Collections.Generic.Dictionary[string,object]'
                   foreach ($header in $options.headers.PSObject.Properties) { $headers[$header.Name] = $header.Value }
                   [Jobs]::Send($id, $options.method, $options.url, $headers, $options.body); return $true }
    'screenshot' { [Jobs]::Picture($id, [Input]::GetForegroundWindow(), $options.maxWidth); return $true }
  }
  $false
}

function Invoke-Request($command, $options) {
  switch ($command) {
    'overlay'  { $r = [AppWindow]::Overlay($hwnd, $options.screen)
                 return [ordered]@{ monitor = $r[0..3]; work = $r[4..7]; dpi = $r[8]; number = $r[9]; count = $r[10] } }
    'settings' { [AppWindow]::Settings($hwnd, $options.width, $options.height, [bool]$options.atBottom); return $true }
    'cursor'   { $p = [Input]::Cursor(); return [ordered]@{ x = $p[0]; y = $p[1] } }
    'move'     { [Input]::Move($options.x, $options.y, $options.ms); return $true }
    'click'    { [Input]::Click($options.button, $options.count); return $true }
    'scroll'   { [Input]::Scroll($options.notches); return $true }
    'type'     { [Input]::Type($options.text, $options.msPerKey); return $true }
    'keys'     { [Input]::Keys($options.keys); return $true }
    'elements' { return Get-ScreenElements $options.withText }
    'hotkeys'  { return ,[Hotkeys]::Set([string[]]$options.names, [string[]]$options.combos) }
    'fullscreen' { return [AppWindow]::IsFullScreen([Input]::GetForegroundWindow()) }
    'media'    { return Invoke-Media $options.action }
    'volume'   { if ($null -ne $options.percent) { [Sound]::Volume = $options.percent }; return [Sound]::Volume }
    'recordSystem' { if ($options.on) { [Sound]::Record() } else { [Sound]::Stop() }; return $true }
    'watchActions' { if ($options.on) { [Watcher]::Start() } else { [Watcher]::Stop() }; return $true }
    'protect'  { return Protect-Text $options.text }
    'unprotect' { return Unprotect-Text $options.text }
    'serve'    { if ($options.on) { return ,[Web]::Serve($options.port) }; [Web]::Stop(); return $true }
    'answer'   { [Web]::Answer($options.id, $options.status, $options.type, $options.body); return $true }
    default    { throw "Unknown command: $command" }
  }
}

$app = Get-Process -Id $AppPid
function Close-NewerCopies {
  $copies = Get-Process -Name $app.ProcessName -ErrorAction SilentlyContinue |
    Where-Object { $_.Id -ne $AppPid -and $_.Path -eq $app.Path -and $_.StartTime -gt $app.StartTime }
  if ($copies) { $copies | Stop-Process -Force; Send 'reopen' }
}

$stdin = New-Object IO.StreamReader([Console]::OpenStandardInput())
$read = $stdin.ReadLineAsync()
$nextCheck = Get-Date
while ($true) {
  if ($read.Wait(1000)) {
    $line = $read.Result
    if ($line -eq $null) { break }
    $id, $command, $payload = $line -split ' ', 3
    try {
      $options = From-Base64 $payload
      if (-not (Start-Request $id $command $options)) { Send "ok $id $(To-Base64 (Invoke-Request $command $options))" }
    }
    catch { Send "err $id $(To-Base64 $_.Exception.Message)" }
    $read = $stdin.ReadLineAsync()
  }
  if ((Get-Date) -ge $nextCheck) { Close-NewerCopies; $nextCheck = (Get-Date).AddSeconds(3) }
}
if (-not $app.WaitForExit(5000)) { $app.Kill() }
