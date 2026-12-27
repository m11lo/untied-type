param([string]$BuildDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'qa/windows-build'))
$ErrorActionPreference = 'Stop'
$build = (Resolve-Path -LiteralPath $BuildDirectory).Path
$project = Split-Path -Parent $PSScriptRoot
& node (Join-Path $PSScriptRoot 'verify-build.mjs') $build
if ($LASTEXITCODE -ne 0) { throw 'Windows build verification failed.' }
$staging = Join-Path $project "qa\private-signing-$([DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'))-$([Guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path $staging | Out-Null

# Only these inventoried files can enter the signing set. Personal word files,
# user backups, private keys, debugging databases and repository state are excluded.
$binaries = @('Flowwrite.dll','Flowwrite-setup.exe','engine-test.exe','tsf-probe.exe')
$scripts = @('Flowwrite-words.ps1','personal-words.ps1','Flowwrite-launch.js','create-desktop-shortcut.ps1','install-signed.ps1')
$version = (Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version
foreach ($name in $binaries) {
    $path = Join-Path $build $name
    if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { throw 'A compiled file is redirected.' }
    $metadata = (Get-Item -LiteralPath $path).VersionInfo
    if ($metadata.ProductName -ne 'Untied Type' -or $metadata.ProductVersion -ne $version -or $metadata.OriginalFilename -ne $name) {
        throw "The signing set contains incorrect version metadata: $name"
    }
}
# Regenerate the public dictionary from reviewed sources without a personal
# profile. Only an exact match to the DLL's embedded build dictionary can enter
# the signing set.
$verifiedDictionary = Join-Path $staging 'flowwrite-dictionary.tsv'
& node (Join-Path $PSScriptRoot 'prepare-dictionary.mjs') $verifiedDictionary
if ($LASTEXITCODE -ne 0 -or
    (Get-FileHash -LiteralPath $verifiedDictionary).Hash -ne (Get-FileHash -LiteralPath (Join-Path $build 'flowwrite-dictionary.tsv')).Hash) {
    throw 'The compiled dictionary differs from the reviewed public dictionary.'
}
foreach ($name in $binaries + @('THIRD-PARTY-NOTICES.txt')) {
    Copy-Item -LiteralPath (Join-Path $build $name) -Destination (Join-Path $staging $name)
}
foreach ($name in $scripts + @('flowwrite.ico','wordmark.png','verify-build.mjs')) {
    $source = Join-Path $PSScriptRoot $name
    if ([IO.File]::GetAttributes($source) -band [IO.FileAttributes]::ReparsePoint) { throw 'A source signing file is redirected.' }
    Copy-Item -LiteralPath $source -Destination (Join-Path $staging $name)
}
$manifest = foreach ($name in $binaries + $scripts + @('flowwrite-dictionary.tsv','flowwrite.ico','wordmark.png','verify-build.mjs','THIRD-PARTY-NOTICES.txt')) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $staging $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name"
}
$manifest | Set-Content -LiteralPath (Join-Path $staging 'UNSIGNED-SHA256SUMS.txt') -Encoding ascii
Write-Output "Verified private signing set: $staging"
Write-Output 'Sign the four PE binaries and five companion scripts using the same trusted publisher and SHA-256 timestamp. No personal word data is included.'
