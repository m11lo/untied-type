param(
  [string]$BuildDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'qa/windows-build'),
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$PublisherThumbprint,
  [switch]$Development,
  [switch]$Stage
)

$ErrorActionPreference = 'Stop'
if ($Stage -and $Development) { throw 'Choose protected staging or development registration.' }
if (!$Development) {
  $installerSignature = Get-AuthenticodeSignature -LiteralPath $PSCommandPath
  if ($installerSignature.Status -ne 'Valid' -or
      $installerSignature.SignerCertificate.Thumbprint -ne $PublisherThumbprint -or !$installerSignature.TimeStamperCertificate) {
    throw 'Run this production installer from the complete signed, timestamped release.'
  }
}
$directory = (Resolve-Path -LiteralPath $BuildDirectory).Path
if ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($directory)).DriveType -ne [IO.DriveType]::Fixed) { throw 'The verified package must be on a local fixed drive.' }
$ancestor = [IO.DirectoryInfo]::new($directory)
while ($ancestor) {
  if ($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The package location is redirected.' }
  $ancestor = $ancestor.Parent
}
$protectedRoot = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFiles)) 'Flowwrite'
if (!$Development -and !$Stage) {
  if ($directory -ine $protectedRoot -and !$directory.StartsWith($protectedRoot + '\',[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Stage the signed release in the protected Program Files\Flowwrite folder first. Use -Development only for private signed development tests.'
  }
}
$binaries = @('Flowwrite.dll', 'Flowwrite-setup.exe', 'engine-test.exe', 'tsf-probe.exe')
$companion = @('Flowwrite-words.ps1','personal-words.ps1','Flowwrite-launch.js','create-desktop-shortcut.ps1','install-signed.ps1')
$companionCount = @($companion | Where-Object { Test-Path -LiteralPath (Join-Path $directory $_) -PathType Leaf }).Count
if ($companionCount -ne 0 -and $companionCount -ne $companion.Count) { throw 'The signed desktop companion set is incomplete.' }
if (!$Development -and $companionCount -ne $companion.Count) { throw 'Production installation requires the complete signed desktop companion.' }
$dictionary = Join-Path $directory 'flowwrite-dictionary.tsv'

if (-not (Test-Path -LiteralPath $dictionary -PathType Leaf)) {
  throw 'The Untied Type dictionary is missing.'
}
if ([IO.File]::GetAttributes($dictionary) -band [IO.FileAttributes]::ReparsePoint) { throw 'The test dictionary is redirected.' }
if ((Get-Item -LiteralPath $dictionary).Length -gt 8MB) {
  throw 'The Untied Type test dictionary exceeds its size limit.'
}

function Assert-ExpectedSignature([string]$Path) {
  $name = [IO.Path]::GetFileName($Path)
  $path = $Path
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Required file missing: $name"
  }
  if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { throw "A signed file is redirected: $name" }
  $signature = Get-AuthenticodeSignature -LiteralPath $path
  if ($signature.Status -ne 'Valid') {
    throw "$name requires a trusted Authenticode signature (current status: $($signature.Status))."
  }
  if ($signature.SignerCertificate.Thumbprint -ne $PublisherThumbprint -or -not $signature.TimeStamperCertificate) {
    throw "$name must be signed by the approved release publisher and timestamped."
  }
}
# Verify every executable before running any part of the build.
$signable = if ($companionCount) { $binaries + $companion } else { $binaries }
foreach ($name in $signable) { Assert-ExpectedSignature (Join-Path $directory $name) }
$versions = @($binaries | ForEach-Object {
  $info = (Get-Item -LiteralPath (Join-Path $directory $_)).VersionInfo
  if ($info.ProductName -ne 'Untied Type' -or $info.OriginalFilename -ne $_ -or $info.ProductVersion -notmatch '^\d+\.\d+\.\d+$') {
    throw "Invalid product metadata: $_"
  }
  $info.ProductVersion
} | Select-Object -Unique)
if ($versions.Count -ne 1) { throw 'The signed binaries have mismatched product versions.' }

# The signed DLL contains the exact test dictionary. Compare it using only
# built-in APIs after signature validation; do not execute adjacent build scripts.
$dllFile = Join-Path $directory 'Flowwrite.dll'
if ((Get-Item -LiteralPath $dllFile).Length -gt 32MB) { throw 'The Untied Type DLL exceeds its size limit.' }
$latin1 = [Text.Encoding]::GetEncoding(28591)
# A substring match alone cannot distinguish the entire dictionary from
# a shortened copy. Pin the reviewed bytes inside the signed installer.
function Read-ReviewedDictionary([string]$Path) {
  $expectedDigest = '783A1877B9FE0CCAC91D91DAB8A18E3D67574A85CE9790535D780E78C654FAE7'
  $bytes = [IO.File]::ReadAllBytes($Path)
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $actual = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','') }
  finally { $sha.Dispose() }
  if ($actual -cne $expectedDigest) { throw 'The Windows dictionary failed its release integrity check.' }
  return $latin1.GetString($bytes)
}
$dictionaryText = Read-ReviewedDictionary $dictionary
$dllText = $latin1.GetString([IO.File]::ReadAllBytes($dllFile))
if (!$dictionaryText -or $dllText.IndexOf($dictionaryText, [StringComparison]::Ordinal) -lt 0) {
  throw 'The test dictionary does not match the signed DLL.'
}

function Assert-BrandFiles([string]$Folder) {
  $expected = @{
    'flowwrite.ico' = 'B329798BE8A84CB90F2C8D69D6DD68CC5B684BF58C51EA6A744D528A84FF854B'
    'wordmark.png' = '1DE468A8B25BDF7A04A08E2B9A09ABEB399590834F329A0B6CAA32B9699516CA'
  }
  foreach ($name in $expected.Keys) {
    $file = Join-Path $Folder $name
    if (!(Test-Path -LiteralPath $file -PathType Leaf) -or
        ([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected[$name]) {
      throw "An Untied Type image is missing or changed: $name"
    }
  }
}
if ($companionCount) { Assert-BrandFiles $directory }
if (!$Development -and (!(Test-Path -LiteralPath (Join-Path $directory 'THIRD-PARTY-NOTICES.txt') -PathType Leaf) -or
    ([IO.File]::GetAttributes((Join-Path $directory 'THIRD-PARTY-NOTICES.txt')) -band [IO.FileAttributes]::ReparsePoint))) {
  throw 'The complete third-party license notices must accompany the release.'
}

function Set-ApplicationPermissions([string]$Path,[bool]$IsDirectory) {
  $administrators = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
  $system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
  $acl = if ($IsDirectory) {[Security.AccessControl.DirectorySecurity]::new()} else {[Security.AccessControl.FileSecurity]::new()}
  $acl.SetOwner($administrators)
  $acl.SetAccessRuleProtection($true,$false)
  $inherit = if ($IsDirectory) {[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'} else {[Security.AccessControl.InheritanceFlags]::None}
  foreach ($sid in @($administrators,$system)) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::FullControl,$inherit,[Security.AccessControl.PropagationFlags]::None,'Allow')
    $acl.AddAccessRule($rule)
  }
  foreach ($sidValue in @('S-1-5-32-545','S-1-15-2-1','S-1-15-2-2')) {
    $sid = [Security.Principal.SecurityIdentifier]::new($sidValue)
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::ReadAndExecute,$inherit,[Security.AccessControl.PropagationFlags]::None,'Allow')
    $acl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $Path -AclObject $acl
}

function Assert-ProtectedPermissions([string]$Path) {
  if ([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint) { throw 'A protected installation path is redirected.' }
  $trusted = @('S-1-5-32-544','S-1-5-18','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')
  $acl = Get-Acl -LiteralPath $Path
  $owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
  if ($owner -notin $trusted) { throw 'A protected installation path has an untrusted owner.' }
  # Include generic write/all as well as file-specific write and ownership rights.
  $writeMask = 0x500D0156
  foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    if ($rule.AccessControlType -ne 'Allow' -or !([int64]$rule.FileSystemRights -band $writeMask)) { continue }
    if ($rule.IdentityReference.Value -in $trusted) { continue }
    if ($rule.IdentityReference.Value -eq 'S-1-3-0' -and ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly)) { continue }
    throw 'A protected installation path grants write access to an untrusted principal.'
  }
}

if ($Stage) {
  # This is the only operation that needs an administrator. The signed
  # registration helper is subsequently run from a normal user session.
  $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
  if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open an administrator PowerShell window to stage the verified signed release.' }
  $programFiles = Split-Path -Parent $protectedRoot
  Assert-ProtectedPermissions $programFiles
  if (![IO.Directory]::Exists($protectedRoot)) {
    New-Item -ItemType Directory -Path $protectedRoot -ErrorAction Stop | Out-Null
    Set-ApplicationPermissions $protectedRoot $true
  }
  Assert-ProtectedPermissions $protectedRoot
  $stageFiles = $signable + @('flowwrite-dictionary.tsv','flowwrite.ico','wordmark.png','THIRD-PARTY-NOTICES.txt')
  $hashes = @{}
  foreach ($name in $stageFiles) { $hashes[$name] = (Get-FileHash -LiteralPath (Join-Path $directory $name) -Algorithm SHA256).Hash }
  $final = Join-Path $protectedRoot ($versions[0] + '-' + $hashes['Flowwrite.dll'].Substring(0,16))
  if ([IO.Directory]::Exists($final)) {
    Assert-ProtectedPermissions $final
    foreach ($name in $stageFiles) {
      $target = Join-Path $final $name
      Assert-ProtectedPermissions $target
      if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $hashes[$name]) {
        throw 'An existing protected release does not match the verified signing package.'
      }
      if ($name -in $signable) { Assert-ExpectedSignature $target }
    }
  } else {
    $temporary = Join-Path $protectedRoot ('staging-' + [Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($temporary)
    Set-ApplicationPermissions $temporary $true
    Assert-ProtectedPermissions $temporary
    foreach ($name in $stageFiles) {
      $target = Join-Path $temporary $name
      Copy-Item -LiteralPath (Join-Path $directory $name) -Destination $target -ErrorAction Stop
      Set-ApplicationPermissions $target $false
      Assert-ProtectedPermissions $target
      if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $hashes[$name]) {
        throw 'Signed release staging failed integrity verification.'
      }
      if ($name -in $signable) { Assert-ExpectedSignature $target }
    }
    Assert-BrandFiles $temporary
    $stagedDictionary = Read-ReviewedDictionary (Join-Path $temporary 'flowwrite-dictionary.tsv')
    $stagedDll = $latin1.GetString([IO.File]::ReadAllBytes((Join-Path $temporary 'Flowwrite.dll')))
    if (!$stagedDictionary -or $stagedDll.IndexOf($stagedDictionary,[StringComparison]::Ordinal) -lt 0) { throw 'Staged dictionary verification failed.' }
    # Rename only after every file is copied and verified. A failed stage never
    # alters an installed release or registers a text service.
    [IO.Directory]::Move($temporary,$final)
  }
  Write-Output "Protected signed release staged: $final"
  Write-Output 'Close the administrator window. Run install-signed.ps1 from this release in your ordinary user PowerShell session with the same publisher thumbprint and -BuildDirectory pointing to this folder.'
  return
}

function Invoke-Checked([string]$File, [string[]]$Arguments) {
  & (Join-Path $directory $File) @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$File failed with exit code $LASTEXITCODE."
  }
}

Invoke-Checked 'engine-test.exe' @($dictionary)
Invoke-Checked 'tsf-probe.exe' @()
$checkAction = if ($Development) {'--check-development'} else {'--check'}
$installAction = if ($Development) {'--install-development'} else {'--install'}
& (Join-Path $directory 'Flowwrite-setup.exe') $checkAction
if ($LASTEXITCODE -ne 0) {
  Invoke-Checked 'Flowwrite-setup.exe' @($installAction)
}
Invoke-Checked 'Flowwrite-setup.exe' @($checkAction)
if ($companionCount) {
  if ($Development) { & (Join-Path $directory 'create-desktop-shortcut.ps1') }
  else { & (Join-Path $directory 'create-desktop-shortcut.ps1') -UseProtectedInstall }
}
Write-Output 'Untied Type is registered. Select it from the Windows input language menu to test live typing.'
