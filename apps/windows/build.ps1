# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
<#
Builds CapeTown for Windows and packs it as an .msix file for the Microsoft Store. Runs on Windows with
the .NET 10 SDK and the Windows SDK (both are on GitHub's Windows build machines and come with Visual Studio).

  pwsh apps/windows/build.ps1                       a package for trying out, signed with a throwaway certificate
  pwsh apps/windows/build.ps1 -IdentityName ... -Publisher ... -PublisherDisplayName ...
                                                    the package for the Store, with the three values from
                                                    Partner Center (Product identity). It is left unsigned:
                                                    the Store signs it.
Result: apps/windows/out/CapeTown_<version>_x64.msix
#>
param(
  [string]$IdentityName = "CapeTown.Test",
  [string]$Publisher = "CN=CapeTown Test",
  [string]$PublisherDisplayName = "CapeTown Test",
  [string]$Version = "",
  [switch]$TestSign
)
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$here = $PSScriptRoot
$out = Join-Path $here "out"

if (-not $Version) {
  $Version = ([xml](Get-Content (Join-Path $here "CapeTown.csproj"))).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
}
# The Store wants four numbers, the last one zero.
$packageVersion = "$Version.0"
if ($packageVersion -notmatch '^\d+\.\d+\.\d+\.0$') { throw "Version must look like 1.2.3, got '$Version'" }

function Find-SdkTool([string]$name) {
  $kits = Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin"
  $tool = Get-ChildItem $kits -Directory -Filter "10.*" | Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object { Join-Path $_.FullName "x64\$name" } | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $tool) { throw "$name not found: install the Windows SDK" }
  $tool
}
function Run([string]$tool, [string[]]$arguments) {
  & $tool @arguments
  if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $tool -Leaf) failed with code $LASTEXITCODE" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
$pkg = Join-Path $out "package"
New-Item $pkg -ItemType Directory | Out-Null

# 1. The description and the pictures, and the index Windows needs to pick a picture by size.
$manifest = Get-Content (Join-Path $here "package\AppxManifest.xml") -Raw
$values = @{ "__IDENTITY_NAME__" = $IdentityName; "__PUBLISHER__" = $Publisher; "__PUBLISHER_DISPLAY_NAME__" = $PublisherDisplayName; "__VERSION__" = $packageVersion }
foreach ($key in $values.Keys) { $manifest = $manifest.Replace($key, [System.Security.SecurityElement]::Escape($values[$key])) }
Set-Content (Join-Path $pkg "AppxManifest.xml") $manifest -Encoding utf8NoBOM
Copy-Item (Join-Path $here "package\Assets") $pkg -Recurse

$makepri = Find-SdkTool "makepri.exe"
$config = Join-Path $out "priconfig.xml"
Run $makepri @("createconfig", "/cf", $config, "/dq", "en-US", "/o")
# One index file for all sizes; the default would split them into extra packages we do not ship.
$xml = [xml](Get-Content $config)
$xml.SelectNodes("//packaging") | ForEach-Object { [void]$_.ParentNode.RemoveChild($_) }
$xml.Save($config)
Run $makepri @("new", "/pr", $pkg, "/cf", $config, "/mn", (Join-Path $pkg "AppxManifest.xml"), "/of", (Join-Path $pkg "resources.pri"), "/o")

# 2. The program itself, with its own .NET.
& dotnet publish (Join-Path $here "CapeTown.csproj") -c Release -r win-x64 -o $pkg --nologo -v minimal
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed" }
Get-ChildItem $pkg -Filter "*.xml" | Where-Object { $_.Name -ne "AppxManifest.xml" } | Remove-Item   # API notes for programmers, not needed to run

# 3. The package.
$msix = Join-Path $out "CapeTown_${Version}_x64.msix"
Run (Find-SdkTool "makeappx.exe") @("pack", "/d", $pkg, "/p", $msix, "/o")

if ($TestSign) {
  # For trying the package on a computer before the Store has signed it. The certificate lives only in the
  # out folder and is good for nothing else.
  $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $Publisher -FriendlyName "CapeTown test package" `
    -CertStoreLocation "Cert:\CurrentUser\My" -NotAfter (Get-Date).AddDays(30)
  Export-Certificate -Cert $cert -FilePath (Join-Path $out "CapeTown-test.cer") | Out-Null
  Run (Find-SdkTool "signtool.exe") @("sign", "/fd", "SHA256", "/sha1", $cert.Thumbprint, $msix)
  Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)"
}

Write-Host "Package: $msix ($([math]::Round((Get-Item $msix).Length / 1MB, 1)) MB), version $packageVersion, identity $IdentityName / $Publisher"
