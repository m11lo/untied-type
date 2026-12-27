param(
    [Parameter(Mandatory)][string]$SigningDirectory,
    [Parameter(Mandatory)][ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$PublisherThumbprint,
    [Parameter(Mandatory)][string]$SignTool,
    [ValidatePattern('^https?://')][string]$TimestampServer = 'http://ts.ssl.com'
)
$ErrorActionPreference = 'Stop'
$directory = (Resolve-Path -LiteralPath $SigningDirectory).Path
$tool = (Resolve-Path -LiteralPath $SignTool).Path
$toolSignature = Get-AuthenticodeSignature -LiteralPath $tool
if ($toolSignature.Status -ne 'Valid' -or $toolSignature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
    throw 'Select SignTool from a trusted Microsoft Windows SDK installation.'
}
$certificate = Get-Item -LiteralPath ('Cert:\CurrentUser\My\' + $PublisherThumbprint) -ErrorAction Stop
if (!$certificate.HasPrivateKey) { throw 'Enroll the issued certificate with its hardware or cloud signing provider first.' }
$chain = [Security.Cryptography.X509Certificates.X509Chain]::new()
try {
    [void]$chain.ChainPolicy.ApplicationPolicy.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.3'))
    if (!$chain.Build($certificate)) { throw 'Windows could not validate the approved code-signing certificate chain.' }
    if ($chain.ChainElements.Count -lt 2) { throw 'A trusted certificate authority must issue the publisher certificate.' }
} finally { $chain.Dispose() }

$files = @('Flowwrite.dll','Flowwrite-setup.exe','engine-test.exe','tsf-probe.exe',
           'Flowwrite-words.ps1','personal-words.ps1','Flowwrite-launch.js','create-desktop-shortcut.ps1','install-signed.ps1')
$expected = $files + @('flowwrite-dictionary.tsv','flowwrite.ico','wordmark.png','verify-build.mjs','THIRD-PARTY-NOTICES.txt')
$actual = @(Get-ChildItem -LiteralPath $directory -Force)
if ($actual.Count -ne ($expected.Count + 1) -or
    @($actual | Where-Object { $_.PSIsContainer -or ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $_.Name -notin ($expected + @('UNSIGNED-SHA256SUMS.txt')) }).Count) {
    throw 'The signing directory contains unexpected or redirected files. Prepare a fresh allowlisted set.'
}
$manifest = @{}
foreach ($line in Get-Content -LiteralPath (Join-Path $directory 'UNSIGNED-SHA256SUMS.txt')) {
    if ($line -match '^([0-9a-fA-F]{64})  ([a-zA-Z0-9_.-]+)$') {
        if ($manifest.ContainsKey($Matches[2])) { throw 'Duplicate file in the signing manifest.' }
        $manifest[$Matches[2]] = $Matches[1]
    } else { throw 'Invalid original signing manifest.' }
}
if ($manifest.Count -ne $expected.Count) { throw 'The unsigned manifest must contain exactly the allowlisted files.' }
foreach ($name in $expected) {
    $path = Join-Path $directory $name
    if (!$manifest.ContainsKey($name) -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $manifest[$name]) {
        throw "The reviewed unsigned file no longer matches the manifest: $name. Prepare a fresh signing set."
    }
}
foreach ($name in $files) {
    $path = Join-Path $directory $name
    & $tool sign /sha1 $PublisherThumbprint /fd SHA256 /tr $TimestampServer /td SHA256 $path
    if ($LASTEXITCODE -ne 0) { throw "Signing did not complete for $name. No installation has taken place." }
    $signature = Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $PublisherThumbprint -or !$signature.TimeStamperCertificate) {
        throw "Signature verification failed for $name. Do not install this set."
    }
}
$signedManifest = foreach ($name in $files) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $directory $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name"
}
$signedManifest | Set-Content -LiteralPath (Join-Path $directory 'SIGNED-SHA256SUMS.txt') -Encoding ascii
Write-Output 'All Untied Type executables and companion scripts were signed and timestamp-verified.'
