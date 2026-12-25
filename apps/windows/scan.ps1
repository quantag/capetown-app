# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
<#
Scans a folder with Microsoft Defender, with today's definitions and its cloud check: once as a zip that counts
as downloaded, once as it is. Ends with an error when something is found, and also when the scan could not be
done, so that nothing is published unscanned.

  pwsh apps/windows/scan.ps1 -Folder portable
#>
param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = "Stop"
$mp = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe"

# Defender's service restarts while it is being set up or updated, and calls into it fail meanwhile.
function Patiently([string]$what, [scriptblock]$do) {
  for ($i = 1; ; $i++) {
    try { return & $do } catch {
      if ($i -ge 8) { throw "${what}: $_" }
      Write-Host "$what, try ${i}: $_"
      Start-Sleep 10
    }
  }
}

if ((Get-Service WinDefend).Status -ne "Running") { Patiently "start" { Start-Service WinDefend } }
Patiently "settings" { Set-MpPreference -MAPSReporting Advanced -DisableArchiveScanning $false }
# The build machine leaves whole drives out of its scans.
Patiently "exclusions" { (Get-MpPreference).ExclusionPath | Where-Object { $_ } | ForEach-Object { Remove-MpPreference -ExclusionPath $_ } }
Patiently "definitions" { Update-MpSignature }
$state = Patiently "state" { Get-MpComputerStatus }
Write-Host "definitions $($state.AntivirusSignatureVersion) of $($state.AntivirusSignatureLastUpdated)"

$path = (Resolve-Path $Folder).Path
$zip = Join-Path ([System.IO.Path]::GetTempPath()) "capetown-scan.zip"
Compress-Archive -Path "$path\*" -DestinationPath $zip -Force
Set-Content $zip -Stream Zone.Identifier -Value "[ZoneTransfer]", "ZoneId=3"
foreach ($target in $zip, $path) {
  $code = -1
  for ($i = 1; $i -le 4; $i++) {
    $said = & $mp -Scan -ScanType 3 -File $target -DisableRemediation | Out-String
    $code = $LASTEXITCODE
    Write-Host $said
    if ($code -eq 0 -or $said -match "Threat") { break }
    Start-Sleep 15
  }
  if ($code -ne 0 -or $said -notmatch "found no threats") { throw "Microsoft Defender did not pass $target (code $code)" }
}
Remove-Item $zip
Write-Host "Microsoft Defender found nothing"
