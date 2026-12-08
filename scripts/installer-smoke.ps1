$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$root = (Get-Location).Path
$version = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
$evidence = Join-Path $root 'out\release-evidence'
$profile = Join-Path $evidence 'install-profile'
$installName = 'Recall Garden RC Verification'
$candidate = Join-Path $root "out\$version\Recall Garden-win32-x64"
$baseline = if ($env:RECALL_GARDEN_BASELINE_PAYLOAD) { $env:RECALL_GARDEN_BASELINE_PAYLOAD } else { Join-Path $root 'out\0.5.0\Recall Garden-win32-x64' }
$oldInstaller = Join-Path $evidence 'setup-0.5.0-isolated.exe'
$installer = Join-Path $evidence 'setup-candidate-isolated.exe'
$installed = Join-Path $env:LOCALAPPDATA "Programs\$installName"
$registered = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$installName"
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) "$installName.lnk"
$menuLink = Join-Path ([Environment]::GetFolderPath('Programs')) "$installName.lnk"
$binary = Join-Path $installed 'app\Recall Garden.exe'
$uninstaller = Join-Path $installed 'Uninstall.exe'

if (!(Test-Path -LiteralPath (Join-Path $baseline 'Recall Garden.exe') -PathType Leaf)) {
  throw 'Set RECALL_GARDEN_BASELINE_PAYLOAD to the archived 0.5.0 Windows application directory.'
}

foreach ($path in @($installed, $registered, $profile, $desktopLink, $menuLink)) {
  if (Test-Path -LiteralPath $path) { throw 'Installation smoke needs an unused verification installation and profile. Existing files were not changed.' }
}
New-Item -ItemType Directory -Path $profile -Force | Out-Null

function Invoke-Setup($executable, $expected = 0) {
  Write-Output "Run $([IO.Path]::GetFileName($executable)), expecting exit $expected"
  $setup = Start-Process -FilePath $executable -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
  if ($setup.ExitCode -ne $expected) { throw "Installer exit $($setup.ExitCode), expected $expected" }
}

function Close-Isolated($process) {
  if (!$process.HasExited) {
    if ($process.Path -ne $binary) { throw 'Unexpected test process source' }
    & taskkill.exe /PID $process.Id /T /F | Out-Null
    $process.WaitForExit()
  }
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    $remaining = Get-Process -Name 'Recall Garden' -ErrorAction SilentlyContinue | Where-Object Path -EQ $binary
    if (!$remaining) { Start-Sleep -Milliseconds 500; return }
    Start-Sleep -Milliseconds 250
  }
  throw 'Isolated Electron child processes still hold the installer target'
}

function Assert-Install($expected) {
  $versionInfo = Get-ItemProperty -LiteralPath $registered
  if ($versionInfo.DisplayVersion -ne $expected -or $versionInfo.InstallLocation -ne $installed) { throw 'Unexpected installer entry' }
  foreach ($path in @($binary, $uninstaller, $desktopLink, $menuLink)) {
    if (!(Test-Path -LiteralPath $path)) { throw 'Missing installation file or shortcut' }
  }
  if ($expected -eq $version) {
    $installedLicense = Join-Path $installed 'app\LICENSE.Recall-Garden.txt'
    if ((Get-FileHash -LiteralPath $installedLicense).Hash -ne (Get-FileHash -LiteralPath (Join-Path $root 'LICENSE')).Hash) {
      throw 'The installed Recall Garden license does not match the source license'
    }
    Write-Output 'Installed Recall Garden MIT notice verified'
  }
}

function Start-Isolated($expected) {
  $log = Join-Path $profile 'phase00.log'
  $linesBefore = if (Test-Path -LiteralPath $log) { @(Get-Content -LiteralPath $log).Count } else { 0 }
  $process = Start-Process -FilePath $binary -ArgumentList ('"--user-data-dir=' + $profile + '"') -WindowStyle Hidden -PassThru
  for ($attempt = 0; $attempt -lt 50; $attempt++) {
    Start-Sleep -Milliseconds 200
    if ((Test-Path -LiteralPath $log) -and ((Get-Content -LiteralPath $log | Select-Object -Skip $linesBefore) -like "*widget ready (Recall Garden $expected)*")) { return $process }
    if ($process.HasExited) { throw 'Installed app stopped before reporting a ready widget' }
  }
  Stop-Process -Id $process.Id
  throw 'Installed widget did not report the expected version'
}

$compiler = if ($env:RECALL_GARDEN_MAKENSIS) { $env:RECALL_GARDEN_MAKENSIS } else { Join-Path $root 'out\release-tools\nsis-3.13\makensis.exe' }
$icon = Join-Path $root 'src\renderer\assets\brand\application.ico'
function Build-Fixture($value, $payload, $output) {
  $peVersion = ($value -split '-')[0]
  & $compiler /INPUTCHARSET UTF8 '/XSetCompress off' "/DINSTALL_NAME=$installName" "/DVERSION=$value" "/DPE_VERSION=$peVersion" `
    "/DOUTPUT=$output" "/DPAYLOAD=$payload" "/DICON=$icon" 'scripts\installer.nsi'
  if ($LASTEXITCODE -ne 0) { throw 'Verification installer could not be built' }
}
Build-Fixture '0.5.0' $baseline $oldInstaller
Build-Fixture $version $candidate $installer

$appProcess = $null
try {
  Invoke-Setup $oldInstaller
  Assert-Install '0.5.0'
  $appProcess = Start-Isolated '0.5.0'
  node tests/fixtures/native-release.mjs seed-install
  if ($LASTEXITCODE -ne 0) { throw 'Could not seed isolated install data' }
  Invoke-Setup $installer 1
  Assert-Install '0.5.0'
  Close-Isolated $appProcess
  $appProcess = $null
  Invoke-Setup $installer
  Assert-Install $version
  $appProcess = Start-Isolated $version
  node tests/fixtures/native-release.mjs check-install
  if ($LASTEXITCODE -ne 0) { throw 'Isolated data changed on upgrade' }
  Close-Isolated $appProcess
  $appProcess = $null
  Invoke-Setup $uninstaller
  foreach ($path in @($registered, $binary, $desktopLink, $menuLink)) {
    if (Test-Path -LiteralPath $path) { throw 'Uninstaller left a registered installation, executable, or shortcut' }
  }
  node tests/fixtures/native-release.mjs check-install
  if ($LASTEXITCODE -ne 0) { throw 'Uninstall failed to preserve the isolated data' }
  Write-Output 'Windows installer, running-version guard, 0.5.0 upgrade, program start, uninstall and preserved SQLite PASS'
} finally {
  if ($appProcess) { Close-Isolated $appProcess }
  if (Test-Path -LiteralPath $uninstaller) { Invoke-Setup $uninstaller }
}
