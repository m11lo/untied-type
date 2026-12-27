param([switch]$UseProtectedInstall)
$ErrorActionPreference = 'Stop'
$sourceManager = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'Flowwrite-words.ps1')).Path
$desktop = [Environment]::GetFolderPath([Environment+SpecialFolder]::DesktopDirectory)
if (!$desktop -or ![IO.Directory]::Exists($desktop)) { throw 'Windows could not find your desktop folder.' }
$powerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$scriptHost = Join-Path $env:SystemRoot 'System32\wscript.exe'
if (!(Test-Path -LiteralPath $scriptHost -PathType Leaf) -or (Get-AuthenticodeSignature -LiteralPath $scriptHost).Status -ne 'Valid') {
    throw 'Windows Script Host is unavailable or untrusted.'
}
$local = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
if (!$local) { throw 'Windows could not find your local application folder.' }
$root = Join-Path $local 'Flowwrite'
[void][IO.Directory]::CreateDirectory($root)
if ([IO.File]::GetAttributes($root) -band [IO.FileAttributes]::ReparsePoint) { throw 'The local app folder is a redirected location.' }
$files = @('Flowwrite-words.ps1','personal-words.ps1','Flowwrite-launch.js','flowwrite.ico','wordmark.png')
$selfSignature = Get-AuthenticodeSignature -LiteralPath $PSCommandPath
if ($selfSignature.Status -eq 'Valid') {
    foreach ($name in @('Flowwrite-words.ps1','personal-words.ps1','Flowwrite-launch.js')) {
        $signature = Get-AuthenticodeSignature -LiteralPath (Join-Path $PSScriptRoot $name)
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $selfSignature.SignerCertificate.Thumbprint -or !$signature.TimeStamperCertificate) {
            throw 'The signed desktop companion must use the same trusted publisher and timestamp.'
        }
    }
} elseif ($selfSignature.Status -ne 'NotSigned') { throw 'The desktop shortcut script has an invalid signature.' }
$protectedRoot = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFiles)) 'Flowwrite'
$hashes = @{}
foreach ($name in $files) { $hashes[$name] = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $name) -Algorithm SHA256).Hash }
if ($hashes['flowwrite.ico'] -ne 'B329798BE8A84CB90F2C8D69D6DD68CC5B684BF58C51EA6A744D528A84FF854B') { throw 'The Untied Type icon failed its integrity check.' }
if ($hashes['wordmark.png'] -ne '1DE468A8B25BDF7A04A08E2B9A09ABEB399590834F329A0B6CAA32B9699516CA') { throw 'The Untied Type wordmark failed its integrity check.' }
$sha = [Security.Cryptography.SHA256]::Create()
try { $version = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($files | ForEach-Object {$hashes[$_]}) -join ':'))).Replace('-','').Substring(0,16) }
finally { $sha.Dispose() }
$managed = Join-Path $root "desktop-$version"
if ($UseProtectedInstall) {
    if ($selfSignature.Status -ne 'Valid' -or
        ($PSScriptRoot -ine $protectedRoot -and !$PSScriptRoot.StartsWith($protectedRoot + '\',[StringComparison]::OrdinalIgnoreCase))) {
        throw 'A production desktop shortcut must use the signed protected installation.'
    }
    $managed = $PSScriptRoot
} elseif (![IO.Directory]::Exists($managed)) {
    [void][IO.Directory]::CreateDirectory($managed)
    foreach ($name in $files) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $managed $name) }
}
if ([IO.File]::GetAttributes($managed) -band [IO.FileAttributes]::ReparsePoint) { throw 'The desktop app folder is a redirected location.' }
foreach ($name in $files) {
    $target = Join-Path $managed $name
    if (([IO.File]::GetAttributes($target) -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $hashes[$name]) {
        throw 'The installed desktop files do not match the reviewed local files.'
    }
}
. (Join-Path $managed 'personal-words.ps1')
Initialize-FlowwriteAutocorrect
$launcher = Join-Path $managed 'Flowwrite-launch.js'
$arguments = '//nologo "' + $launcher + '"'
$shell = New-Object -ComObject WScript.Shell
$icon = Join-Path $managed 'flowwrite.ico'
# Windows associates the shortcut icon with the main window by AppUserModelID.
# Use the documented shell-link property store to persist that identifier.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
public static class FlowwriteShortcutIdentity {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern void SHChangeNotify(int change, uint flags, string first, string second);

    public static void Refresh(string path) {
        SHChangeNotify(0x2000, 0x1005, path, null); // UPDATEITEM, PATHW, FLUSH
    }
    public static void Renamed(string oldPath, string path) {
        SHChangeNotify(1, 0x1005, oldPath, path); // RENAMEITEM
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct PropertyKey {
        public Guid FormatId;
        public uint PropertyId;
    }
    [StructLayout(LayoutKind.Explicit)]
    private struct PropVariant {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public IntPtr Value;
        [FieldOffset(8)] private decimal Storage;
    }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }
    public static void Set(string path, string appId) {
        object link = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
        PropVariant value = new PropVariant { Type = 31, Value = Marshal.StringToCoTaskMemUni(appId) };
        try {
            IPersistFile file = (IPersistFile)link;
            file.Load(path, 2);
            IPropertyStore store = (IPropertyStore)link;
            PropertyKey key = new PropertyKey { FormatId = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), PropertyId = 5 };
            store.SetValue(ref key, ref value);
            store.Commit();
            file.Save(path, true);
        } finally {
            Marshal.FreeCoTaskMem(value.Value);
            Marshal.FinalReleaseComObject(link);
        }
    }
}
'@
$oldSourceArguments = '-NoProfile -STA -WindowStyle Hidden -File "' + $sourceManager + '"'
$managedPattern = '^' + [regex]::Escape('-NoProfile -STA -WindowStyle Hidden -File "' + $root + '\desktop-') + '[A-F0-9]{16}\\Flowwrite-words\.ps1"$'
$launcherPattern = '^' + [regex]::Escape('//nologo "' + $root + '\desktop-') + '[A-F0-9]{16}\\Flowwrite-launch\.js"$'
$protectedPattern = '^' + [regex]::Escape('//nologo "' + $protectedRoot) + '(?:\\[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)*\\Flowwrite-launch\.js"$'
function Test-FlowwriteShortcut($Shortcut) {
    ($Shortcut.TargetPath -eq $powerShell -and ($Shortcut.Arguments -eq $oldSourceArguments -or $Shortcut.Arguments -match $managedPattern)) -or
    ($Shortcut.TargetPath -eq $scriptHost -and ($Shortcut.Arguments -match $launcherPattern -or $Shortcut.Arguments -match $protectedPattern))
}
function Set-FlowwriteShortcut([string]$Path) {
    $shortcut = $shell.CreateShortcut($Path)
    if ([IO.File]::Exists($Path) -and !(Test-FlowwriteShortcut $shortcut)) {
        throw "A different shortcut already uses this name: $Path"
    }
    if (!$UseProtectedInstall -and $shortcut.Arguments -match $protectedPattern) {
        throw 'An existing shortcut points to the protected signed installation. Update that signed installation to replace it.'
    }
    $shortcut.TargetPath = $scriptHost
    $shortcut.Arguments = $arguments
    $shortcut.WorkingDirectory = $managed
    $shortcut.Description = 'Open Untied Type to manage your spelling corrections.'
    $shortcut.IconLocation = "$icon,0"
    $shortcut.Save()
    [FlowwriteShortcutIdentity]::Set($Path, 'Flowwrite.Desktop.Words')
    [FlowwriteShortcutIdentity]::Refresh($Path)
}

# Preserve the existing AppUserModelID and upgrade only recognized links.
# Update the target before renaming so even the old link opens the new version.
function Update-UntiedTypeLink([string]$Folder, [switch]$Pinned) {
    $link = Join-Path $Folder 'Untied Type.lnk'
    if ([IO.File]::Exists($link)) {
        if (!$Pinned -or (Test-FlowwriteShortcut ($shell.CreateShortcut($link)))) {
            Set-FlowwriteShortcut $link
        }
        return
    }
    foreach ($oldName in @('Flowwrite.lnk','Flowwrite - My words.lnk')) {
        $oldLink = Join-Path $Folder $oldName
        if ([IO.File]::Exists($oldLink) -and (Test-FlowwriteShortcut ($shell.CreateShortcut($oldLink)))) {
            Set-FlowwriteShortcut $oldLink
            [IO.File]::Move($oldLink,$link)
            [FlowwriteShortcutIdentity]::Renamed($oldLink,$link)
            [FlowwriteShortcutIdentity]::Refresh($link)
            return
        }
    }
    if (!$Pinned) { Set-FlowwriteShortcut $link }
}

Update-UntiedTypeLink $desktop
$programs = [Environment]::GetFolderPath([Environment+SpecialFolder]::Programs)
if ($programs -and [IO.Directory]::Exists($programs)) { Update-UntiedTypeLink $programs }

# Only refresh existing pins. Windows Explorer owns their order and state.
$pins = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::ApplicationData)) 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
if ([IO.Directory]::Exists($pins)) {
    Update-UntiedTypeLink $pins -Pinned
    Get-ChildItem -LiteralPath $pins -Filter '*.lnk' -File | Where-Object Name -ne 'Untied Type.lnk' | ForEach-Object {
        if (Test-FlowwriteShortcut ($shell.CreateShortcut($_.FullName))) { Set-FlowwriteShortcut $_.FullName }
    }
}
Write-Output "Desktop shortcut ready: $(Join-Path $desktop 'Untied Type.lnk')"
