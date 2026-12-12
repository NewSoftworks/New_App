$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\..\.."
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
New-Item -ItemType Directory -Force release | Out-Null

function Invoke-Tool($tool, $arguments) {
  & $tool @arguments
  if ($LASTEXITCODE) { throw "$tool failed" }
}

Invoke-Tool npx @('neu', 'build', '--release', '--embed-resources')
Invoke-Tool node @('scripts/icon.mjs', 'resources/icons/app.png', 'dist/new.ico')
Copy-Item dist\hey-new\hey-new-win_x64.exe "release\New-$version-windows-x64-portable.exe"

$inno = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe") |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $inno) { throw 'Inno Setup 6 is needed: https://jrsoftware.org/isdl.php' }
Invoke-Tool $inno @("/DVersion=$version", 'packaging\windows\installer.iss')
Invoke-Tool wix @('build', 'packaging\windows\installer.wxs', '-arch', 'x64', '-d', "Version=$version", '-pdbtype', 'none', '-o', "release\New-$version-windows-x64.msi")
