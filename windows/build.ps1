param(
  [Parameter(Mandatory = $true)][string]$Zig,
  [string]$ResourceCompiler,
  [string]$Profile,
  [switch]$TestsOnly,
  [switch]$CompileOnly,
  [switch]$Wasi
)
$ErrorActionPreference = 'Stop'
if ($Profile) { $Profile = (Resolve-Path -LiteralPath $Profile).Path }
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$outputName = if ($Wasi) { 'qa/windows-wasi' } else { 'qa/windows-build' }
$output = Join-Path (Get-Location).Path $outputName
New-Item -ItemType Directory -Path $output -Force | Out-Null
$env:ZIG_GLOBAL_CACHE_DIR = Join-Path (Get-Location).Path 'qa/windows-build/zig-global'
$env:ZIG_LOCAL_CACHE_DIR = Join-Path (Get-Location).Path 'qa/windows-build/zig-local'
$zigTool = (Resolve-Path -LiteralPath $Zig).Path

function Invoke-Checked([string]$Program, [string[]]$Arguments) {
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Command failed ($LASTEXITCODE): $Program" }
}

$compilerArgs = @('c++', '-target', 'x86_64-windows-gnu', '-std=c++20', '-O2', '-Wall', '-Wextra', '-Werror=format-security', '-fstack-protector-strong')
$dictionary = Join-Path $output 'flowwrite-dictionary.tsv'
$test = Join-Path $output 'engine-test.exe'
$probe = Join-Path $output 'tsf-probe.exe'
$dll = Join-Path $output 'Flowwrite.dll'
$dictionaryArgs = @('windows/prepare-dictionary.mjs', $dictionary)
if ($Profile) { $dictionaryArgs += $Profile }
Invoke-Checked 'node' $dictionaryArgs
if ($Wasi) {
  $wasiTest = Join-Path $output 'engine-test.wasm'
  $wasiCompilerArgs = @('c++', '-target', 'wasm32-wasi', '-std=c++20', '-O2', '-Wall', '-Wextra', '-fno-exceptions', '-fsanitize=undefined', '-fsanitize-trap=undefined')
  Invoke-Checked $zigTool ($wasiCompilerArgs + @('windows/engine.cpp', 'windows/engine_test.cpp', '-o', $wasiTest))
  Invoke-Checked 'node' @('windows/run-wasi-test.mjs', $wasiTest, $output)
  $wasiFuzz = Join-Path $output 'fuzz-engine.wasm'
  Invoke-Checked $zigTool ($wasiCompilerArgs + @('-DFLOWWRITE_STANDALONE_FUZZ', 'windows/engine.cpp', 'windows/fuzz_engine.cpp', '-o', $wasiFuzz))
  Invoke-Checked 'node' @('windows/run-wasi-test.mjs', $wasiFuzz, $output)
  return
}

$version = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d{1,5}\.\d{1,5}\.\d{1,5}$' -or
    @($version.Split('.') | Where-Object { [int]$_ -gt 65535 }).Count) {
  throw 'The Windows product version must be a three-part numeric version.'
}
$numericVersion = ($version.Replace('.', ',')) + ',0'
if (!$ResourceCompiler) {
  $sdkRoot = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFilesX86)) 'Windows Kits\10\bin'
  if ([IO.Directory]::Exists($sdkRoot)) {
    $ResourceCompiler = Get-ChildItem -LiteralPath $sdkRoot -Directory |
      Sort-Object Name -Descending |
      ForEach-Object { Join-Path $_.FullName 'x64\rc.exe' } |
      Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
      Select-Object -First 1
  }
  if (!$ResourceCompiler) {
    $localCompiler = Join-Path (Get-Location).Path 'qa/signing-tools/resource-compiler/rc.exe'
    if (Test-Path -LiteralPath $localCompiler -PathType Leaf) { $ResourceCompiler = $localCompiler }
  }
}
if (!$ResourceCompiler) { throw 'Install the Microsoft Windows SDK Build Tools or provide -ResourceCompiler for its signed rc.exe.' }
$ResourceCompiler = (Resolve-Path -LiteralPath $ResourceCompiler).Path
foreach ($file in @($ResourceCompiler,(Join-Path (Split-Path -Parent $ResourceCompiler) 'rcdll.dll'))) {
  $signature = Get-AuthenticodeSignature -LiteralPath $file
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
    throw 'The Windows resource compiler and its library must have valid Microsoft signatures.'
  }
}
function New-VersionResource([string]$Filename,[string]$Description,[int]$FileType) {
  $source = Join-Path $output "$Filename.rc"
  $resourceFile = Join-Path $output "$Filename.res"
  $iconPath = (Resolve-Path -LiteralPath 'windows/flowwrite.ico').Path.Replace('\','/')
  if ((Get-FileHash -LiteralPath $iconPath -Algorithm SHA256).Hash -ne 'B329798BE8A84CB90F2C8D69D6DD68CC5B684BF58C51EA6A744D528A84FF854B') { throw 'The Windows icon does not match the reviewed artwork.' }
  $contents = @"
1 ICON "$iconPath"
1 VERSIONINFO
FILEVERSION $numericVersion
PRODUCTVERSION $numericVersion
FILEFLAGSMASK 0x3fL
FILEFLAGS 0
FILEOS 0x40004L
FILETYPE $FileType
FILESUBTYPE 0
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "ProductName", "Untied Type"
      VALUE "ProductVersion", "$version"
      VALUE "FileVersion", "$version"
      VALUE "FileDescription", "$Description"
      VALUE "OriginalFilename", "$Filename"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x0409, 1200
  END
END
"@
  [IO.File]::WriteAllText($source,$contents,[Text.UTF8Encoding]::new($false))
  Invoke-Checked $ResourceCompiler @('/nologo', '/fo', $resourceFile, $source) | Out-Host
  return $resourceFile
}
function Assert-VersionMetadata([string]$Path) {
  $metadata = (Get-Item -LiteralPath $Path).VersionInfo
  if ($metadata.ProductName -ne 'Untied Type' -or $metadata.ProductVersion -ne $version -or
      $metadata.OriginalFilename -ne [IO.Path]::GetFileName($Path)) {
    throw "Required product metadata is missing: $([IO.Path]::GetFileName($Path))"
  }
}
$testVersion = New-VersionResource 'engine-test.exe' 'Untied Type spelling regression tests' 1
Invoke-Checked $zigTool ($compilerArgs + @('windows/engine.cpp', 'windows/engine_test.cpp', $testVersion, '-o', $test))
Assert-VersionMetadata $test
if (-not $CompileOnly) { Invoke-Checked $test @($dictionary) }

if (-not $TestsOnly) {
  $probeVersion = New-VersionResource 'tsf-probe.exe' 'Untied Type Windows text service diagnostic' 1
  Invoke-Checked $zigTool ($compilerArgs + @('windows/probe.cpp', $probeVersion, '-lole32', '-luuid', '-o', $probe))
  Assert-VersionMetadata $probe
  if (-not $CompileOnly) { Invoke-Checked $probe @() }
  # Zig's assembler cache may not track the contents of an .incbin input.
  # Include the dictionary digest in both the source and artifact identity.
  $dictionaryHash = (Get-FileHash -LiteralPath $dictionary -Algorithm SHA256).Hash.ToLowerInvariant()
  $resourceScript = Join-Path $output "dictionary-$dictionaryHash.S"
  $resource = Join-Path $output "dictionary-$dictionaryHash.obj"
  $dictionaryPath = $dictionary.Replace('\', '/')
  $resourceLines = @(
    "# Flowwrite dictionary SHA256 $dictionaryHash",
    '.section .rdata,"dr"', '.globl flowwrite_dictionary_begin', '.globl flowwrite_dictionary_end',
    'flowwrite_dictionary_begin:', ".incbin `"$dictionaryPath`"", 'flowwrite_dictionary_end:'
  )
  [System.IO.File]::WriteAllLines($resourceScript, $resourceLines, [System.Text.UTF8Encoding]::new($false))
  Invoke-Checked $zigTool @('cc', '-target', 'x86_64-windows-gnu', '-c', $resourceScript, '-o', $resource)
  $dllVersion = New-VersionResource 'Flowwrite.dll' 'Untied Type Windows spelling text service' 2
  Invoke-Checked $zigTool ($compilerArgs + @('-shared', 'windows/exports.def', $resource, $dllVersion, 'windows/tsf.cpp', 'windows/engine.cpp', '-lole32', '-loleaut32', '-luser32', '-lshell32', '-ladvapi32', '-luuid', '-o', $dll))
  Assert-VersionMetadata $dll
  $setup = Join-Path $output 'Flowwrite-setup.exe'
  $setupVersion = New-VersionResource 'Flowwrite-setup.exe' 'Untied Type Windows registration helper' 1
  Invoke-Checked $zigTool ($compilerArgs + @('windows/registration.cpp', $setupVersion, '-lole32', '-ladvapi32', '-lshell32', '-luuid', '-lwintrust', '-o', $setup))
  Assert-VersionMetadata $setup
  Invoke-Checked 'node' @('windows/verify-build.mjs', $output)
  # Carry the upstream data and compiler-runtime licence notices with every
  # binary package. These are public notices, never personal preferences.
  $toolRoot = Split-Path -Parent $zigTool
  $notices = @(
    'Untied Type third-party notices',
    'English word and phrase data: SymSpell, Google Books Ngram (CC BY 3.0) and SCOWL.',
    'Pronunciations: Carnegie Mellon University CMUdict. The data was filtered and converted to local dictionary formats.',
    'C++ runtime build toolchain: Zig 0.15.2 and its bundled LLVM libc++/libc++abi and MinGW runtime.',
    'https://github.com/wolfgarbe/SymSpell',
    'https://storage.googleapis.com/books/ngrams/books/datasetsv2.html',
    'https://creativecommons.org/licenses/by/3.0/',
    'https://wordlist.aspell.net/',
    'https://github.com/cmusphinx/cmudict',
    'https://ziglang.org/'
  )
  foreach ($notice in @('LICENSE','dist/data/SYMSPELL-LICENSE.txt','dist/data/SCOWL-README.txt','dist/data/CMUDICT-LICENSE.txt')) {
    $notices += @('',"--- $([IO.Path]::GetFileName($notice)) ---",(Get-Content -LiteralPath $notice -Raw))
  }
  foreach ($notice in @('LICENSE','lib/libcxx/LICENSE.TXT','lib/libcxxabi/LICENSE.TXT','lib/libc/mingw/COPYING')) {
    $notices += @('',"--- Zig distribution: $notice ---",(Get-Content -LiteralPath (Join-Path $toolRoot $notice) -Raw))
  }
  [IO.File]::WriteAllText((Join-Path $output 'THIRD-PARTY-NOTICES.txt'),($notices -join "`n"),[Text.UTF8Encoding]::new($false))
}
