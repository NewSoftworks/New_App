New-Item -ItemType Directory -Force results | Out-Null
Start-Transcript results\log.txt
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot($name) {
  $b = [Windows.Forms.SystemInformation]::VirtualScreen
  $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
  [Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
  $bmp.Save("$pwd\results\$name.png")
}
$setup = Get-Item release\*-setup.exe
Start-Process $setup -ArgumentList '/VERYSILENT', '/TASKS=desktopicon,startup' -Wait
$dir = "$env:LOCALAPPDATA\Programs\New"
Get-ChildItem $dir | Out-String
Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter New.lnk | % FullName
Test-Path ([Environment]::GetFolderPath('Desktop') + '\New.lnk')
Start-Process "$dir\New.exe"; Start-Sleep 15; Shot '1-welcome'
Get-ChildItem $dir -Force | Out-String
if (Test-Path "$dir\log.txt") { Get-Content "$dir\log.txt" }
Start-Process "$dir\New.exe"; Start-Sleep 6; "copies: $(@(Get-Process New).Count)"
Get-Process New | Stop-Process -Force; Start-Sleep 2
Start-Process "$dir\unins000.exe" -ArgumentList '/VERYSILENT' -Wait; Start-Sleep 3
Get-ChildItem $dir -ErrorAction SilentlyContinue | Out-String
$msi = Get-Item release\*.msi
$p = Start-Process msiexec -ArgumentList '/i', "`"$msi`"", '/qn', '/l*v', 'results\msi.txt' -Wait -PassThru; "msi install $($p.ExitCode)"
Get-ChildItem $dir | Out-String
Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter New.lnk | % FullName
Start-Process "$dir\New.exe"; Start-Sleep 12; Shot '2-msi'; Get-Process New | Stop-Process -Force; Start-Sleep 2
$p = Start-Process msiexec -ArgumentList '/x', "`"$msi`"", '/qn' -Wait -PassThru; "msi remove $($p.ExitCode)"
Get-ChildItem $dir -ErrorAction SilentlyContinue | Out-String
Remove-Item results\msi.txt
Stop-Transcript
