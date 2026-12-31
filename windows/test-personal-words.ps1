$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'personal-words.ps1')
$root = Join-Path (Split-Path -Parent $PSScriptRoot) "qa/words-test-$([Guid]::NewGuid().ToString('N'))"
$profilePath = Join-Path $root 'flowwrite-personal.tsv'

$words = Update-FlowwriteWords -Action Save -From 'thims' -To 'this' -Path $profilePath
if ($words.Pairs.thims -ne 'this') { throw 'First correction did not save' }
$words = Update-FlowwriteWords -Action Save -From 'aslo' -To 'also' -Path $profilePath
if ($words.Pairs.Count -ne 2) { throw 'Atomic replacement lost an existing correction' }
$words = Update-FlowwriteWords -Action Keep -From 'thims' -Path $profilePath
if (!$words.Keep.ContainsKey('thims') -or $words.Pairs.ContainsKey('thims')) { throw 'Keep action did not replace correction' }
$words = Update-FlowwriteWords -Action Remove -From 'aslo' -Path $profilePath
if ($words.Pairs.Count -ne 0) { throw 'Remove action failed' }
$words = Read-FlowwriteWords -Path $profilePath
if (!$words.Keep.ContainsKey('thims')) { throw 'Word did not survive reload' }
$null = Update-FlowwriteWords -Action Save -From 'aslo' -To 'also' -Path $profilePath
$backupPath = Join-Path $root 'backup.json'
[IO.File]::WriteAllText($backupPath,'{"version":1,"keep":["aslo","gonna"],"pairs":{"thims":"this","aslo":"aloe","freind":"friend"},"typingPatterns":{}}')
$words = Update-FlowwriteWords -Action Import -BackupPath $backupPath -Path $profilePath
if (!$words.Keep.ContainsKey('thims') -or !$words.Keep.ContainsKey('gonna') -or $words.Pairs.ContainsKey('thims') -or
    $words.Pairs.aslo -ne 'also' -or $words.Pairs.freind -ne 'friend') { throw 'Backup import failed to preserve existing choices' }
$beforeImport = [IO.File]::ReadAllText($profilePath)
$null = Update-FlowwriteWords -Action Import -BackupPath $backupPath -Path $profilePath
if ([IO.File]::ReadAllText($profilePath) -cne $beforeImport) { throw 'Repeated backup import changed existing choices' }

# The manager must preserve all other rows even for words matching
# PowerShell collection properties. Include both types and a backup merge.
$editPath = Join-Path $root 'edit.tsv'
[IO.File]::WriteAllText($backupPath,'{"version":1,"keep":["keys","count","psbase"],"pairs":{"aslo":"also","teh":"the"}}')
$null = Update-FlowwriteWords -Action Import -BackupPath $backupPath -Path $editPath
$null = Update-FlowwriteWords -Action Save -From 'keys' -To 'key' -OriginalWord 'keys' -Path $editPath
$null = Update-FlowwriteWords -Action Save -From 'count' -To 'counts' -OriginalWord 'count' -Path $editPath
$null = Update-FlowwriteWords -Action Keep -From 'gonna' -OriginalWord 'psbase' -Path $editPath
$edited = Read-FlowwriteWords $editPath
if ($edited.Pairs.PSBase.Count -ne 4 -or $edited.Keep.PSBase.Count -ne 1 -or !$edited.Keep.gonna -or
    $edited.Pairs['keys'] -ne 'key' -or $edited.Pairs['count'] -ne 'counts' -or $edited.Pairs.aslo -ne 'also') {
    throw 'A word matching a collection member hid or replaced other words.'
}
$snapshot = [IO.File]::ReadAllText($editPath)
foreach ($attempt in @(
    @{ Action='Save'; From='aslo'; To='aloe'; NewOnly=$true },
    @{ Action='Save'; From='aslo'; To='aloe'; OriginalWord='aslo'; OriginalReplacement='older' },
    @{ Action='Keep'; From='gonna'; OriginalWord='teh'; OriginalReplacement='the' },
    @{ Action='Remove'; From='teh'; OriginalWord='teh'; OriginalReplacement='old' }
)) {
    $rejected = $false
    try { $null = Update-FlowwriteWords @attempt -Path $editPath } catch { $rejected = $true }
    if (!$rejected -or [IO.File]::ReadAllText($editPath) -cne $snapshot) { throw 'A conflicting edit changed the file.' }
}

[IO.File]::WriteAllText($backupPath,'{"version":1,"keep":[],"pairs":{"invalid":42}}')
try { $null = Update-FlowwriteWords -Action Import -BackupPath $backupPath -Path $profilePath; throw 'Invalid backup was accepted' }
catch { if ($_.Exception.Message -eq 'Invalid backup was accepted') { throw } }
if ([IO.File]::ReadAllText($profilePath) -cne $beforeImport) { throw 'Invalid backup changed the stored list' }
[IO.File]::WriteAllText($backupPath,'{"version":true,"keep":[],"pairs":{"invalid":"word"}}')
try { $null = Update-FlowwriteWords -Action Import -BackupPath $backupPath -Path $profilePath; throw 'Invalid backup version was accepted' }
catch { if ($_.Exception.Message -eq 'Invalid backup version was accepted') { throw } }
if ([IO.File]::ReadAllText($profilePath) -cne $beforeImport) { throw 'Invalid backup version changed the stored list' }
$before = [IO.File]::ReadAllText($profilePath)
try { $null = Update-FlowwriteWords -Action Save -From "bad`tword" -To 'word' -Path $profilePath; throw 'Invalid correction was accepted' }
catch { if ($_.Exception.Message -eq 'Invalid correction was accepted') { throw } }
if ([IO.File]::ReadAllText($profilePath) -cne $before) { throw 'Invalid correction changed the stored list' }
[IO.File]::WriteAllText($profilePath,"bad row`n")
try { $null = Update-FlowwriteWords -Action Save -From 'yonug' -To 'young' -Path $profilePath; throw 'Corrupt profile was overwritten' }
catch { if ($_.Exception.Message -eq 'Corrupt profile was overwritten') { throw } }
if ([IO.File]::ReadAllText($profilePath) -cne "bad row`n") { throw 'Corrupt profile was changed' }
$wrongExtension = Join-Path $root 'backup.txt'
[IO.File]::WriteAllText($wrongExtension,'{"version":1,"keep":[],"pairs":{}}')
try { $null = Read-FlowwriteWordBackup $wrongExtension; throw 'Renamed backup was accepted' }
catch { if ($_.Exception.Message -eq 'Renamed backup was accepted') { throw } }
# A junction in an ancestor directory must not redirect local preference writes.
$target = Join-Path $root 'isolated-target'
$junction = Join-Path $root 'isolated-junction'
[void][IO.Directory]::CreateDirectory($target)
New-Item -ItemType Junction -Path $junction -Target $target | Out-Null
try {
    try { $null = Update-FlowwriteWords -Action Save -From 'thims' -To 'this' -Path (Join-Path $junction 'nested\flowwrite-personal.tsv'); throw 'Redirected preference path was accepted' }
    catch { if ($_.Exception.Message -eq 'Redirected preference path was accepted') { throw } }
    if (@(Get-ChildItem -LiteralPath $target -Force).Count) { throw 'A redirected preference write reached the target.' }
} finally {
    if ([IO.File]::GetAttributes($junction) -band [IO.FileAttributes]::ReparsePoint) { [IO.Directory]::Delete($junction) }
}
Write-Output 'Personal-word storage tests passed (isolated synthetic profile).'

# The background setting has its own persistent storage and is read by other
# processes even after the one that saved the setting has exited.
$settingsKey = "Software\Flowwrite\Tests\$([Guid]::NewGuid().ToString('N'))"
$job = $null
try {
    if (Read-FlowwriteAutocorrect -KeyPath $settingsKey) { throw 'A missing registry preference must fail closed.' }
    Initialize-FlowwriteAutocorrect -KeyPath $settingsKey
    if (Read-FlowwriteAutocorrect -KeyPath $settingsKey) { throw 'A new installation must wait for opt-in.' }
    Set-FlowwriteAutocorrect -Enabled $true -KeyPath $settingsKey
    Initialize-FlowwriteAutocorrect -KeyPath $settingsKey
    if (!(Read-FlowwriteAutocorrect -KeyPath $settingsKey)) { throw 'Initialization disabled a previously enabled profile.' }
    $job = Start-Job -ScriptBlock {
        param($Helper, $Key)
        $ErrorActionPreference = 'Stop'
        . $Helper
        Set-FlowwriteAutocorrect -Enabled $false -KeyPath $Key
    } -ArgumentList (Join-Path $PSScriptRoot 'personal-words.ps1'),$settingsKey
    if (!(Wait-Job -Job $job -Timeout 30) -or $job.State -ne 'Completed') { throw 'The separate settings process did not finish.' }
    Receive-Job -Job $job -ErrorAction Stop | Out-Null
    if (Read-FlowwriteAutocorrect -KeyPath $settingsKey) { throw 'Autocorrect resumed after the settings process closed.' }
    Initialize-FlowwriteAutocorrect -KeyPath $settingsKey
    if (Read-FlowwriteAutocorrect -KeyPath $settingsKey) { throw 'Reinitialization overrode the saved off preference.' }
    Set-FlowwriteAutocorrect -Enabled $true -KeyPath $settingsKey
    if (!(Read-FlowwriteAutocorrect -KeyPath $settingsKey)) { throw 'Autocorrect did not resume.' }

    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($settingsKey,$true)
    try {
        $key.SetValue('AutocorrectEnabled','1',[Microsoft.Win32.RegistryValueKind]::String)
        if (Read-FlowwriteAutocorrect -KeyPath $settingsKey) { throw 'Invalid setting type enabled autocorrect.' }
        $key.SetValue('AutocorrectEnabled',2,[Microsoft.Win32.RegistryValueKind]::DWord)
        if (Read-FlowwriteAutocorrect -KeyPath $settingsKey) { throw 'Invalid setting value enabled autocorrect.' }
    } finally { $key.Dispose() }
    Set-FlowwriteAutocorrect -Enabled $true -KeyPath $settingsKey
    if (!(Read-FlowwriteAutocorrect -KeyPath $settingsKey)) { throw 'A malformed preference could not be repaired.' }
    if ([IO.File]::ReadAllText($profilePath) -cne "bad row`n") { throw 'Changing autocorrect modified personal words.' }
} finally {
    if ($job) { Remove-Job -Job $job -Force }
    [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($settingsKey, $false)
}
Write-Output 'Persistent background autocorrect setting tests passed (isolated test key).'

# The live Windows spelling directory is never used by these tests.
$folder = Join-Path $root 'spelling'
[void][IO.Directory]::CreateDirectory($folder)
$list = Join-Path $folder 'UntiedType-en-US.acl'
$default = Join-Path $folder 'default.acl'
[IO.File]::WriteAllText($default,'existing')
$private = Join-Path $root 'example.tsv'
$sync = @{Folder=$folder; ProfilePath=$private; KeyPath=$settingsKey}
try {
    if ((Sync-FlowwriteWindowsList @sync) -or [IO.File]::Exists($list)) { throw 'Missing preference activated Windows fixes.' }
    Set-FlowwriteAutocorrect -Enabled $true -KeyPath $settingsKey
    if (!(Sync-FlowwriteWindowsList @sync)) { throw 'List did not start.' }
    $bytes = [IO.File]::ReadAllBytes($list)
    if ($bytes[0] -ne 255 -or $bytes[1] -ne 254) { throw 'Wrong Windows spelling format.' }
    $original = [IO.File]::ReadAllLines($list)
    foreach ($pair in @("ikm|I'm","ive|I've",'thims|this','aslo|also','yonug|young','avadable|available','gi|go','ust|just',
        'bcak|back','contniue|continue','desighner|designer','likley|likely','geneurally|generally','passowrd|password',
        'acheiving|achieving','embarrasing|embarrassing','llok|look','comminly|commonly','syens|science',"couldn|couldn't")) {
        if ($original -cnotcontains $pair) { throw "Missing $pair" }
    }
    if ($original -cmatch "^(nor|no|greta|its|were|lets|juts|rn|gonna|giirl|peepul|publix|haven|cany|wud)\|" -or
        $original -cnotmatch "^[a-z]+\|[a-zA-Z]+('[a-z]+)?$") { throw 'Unexpected list entry.' }
    $time = [IO.File]::GetLastWriteTimeUtc($list)
    $null = Sync-FlowwriteWindowsList @sync
    if ([IO.File]::GetLastWriteTimeUtc($list) -ne $time) { throw 'Unnecessary rewrite on activation.' }
    $null = Update-FlowwriteWords -Path $private -Action Keep -From 'thims'
    $null = Update-FlowwriteWords -Path $private -Action Save -From 'aslo' -To 'aloe'
    $null = Update-FlowwriteWords -Path $private -Action Save -From 'frrend' -To 'friend'
    $null = Sync-FlowwriteWindowsList @sync
    $custom = [IO.File]::ReadAllLines($list)
    if ($custom -contains 'thims|this' -or $custom -contains 'aslo|also' -or
        $custom -notcontains 'aslo|aloe' -or $custom -notcontains 'frrend|friend') { throw 'Personal spelling priority failed.' }
    $null = Update-FlowwriteWords -Path $private -Action Remove -From 'frrend'
    $null = Sync-FlowwriteWindowsList @sync
    if ([IO.File]::ReadAllLines($list) -contains 'frrend|friend') { throw 'Removed spelling is still active.' }
    [IO.File]::WriteAllText($private,'invalid')
    Set-FlowwriteAutocorrect -Enabled $false -KeyPath $settingsKey
    if ((Sync-FlowwriteWindowsList @sync) -or [IO.File]::Exists($list)) { throw 'Cannot pause with an invalid profile.' }
    [IO.File]::WriteAllText($list,'different')
    $refused = $false
    try { $null = Sync-FlowwriteWindowsList @sync } catch { $refused = $true }
    if (!$refused -or [IO.File]::ReadAllText($list) -cne 'different' -or
        [IO.File]::ReadAllText($default) -cne 'existing') { throw 'Unrelated Windows spelling data was changed.' }
} finally {
    [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($settingsKey,$false)
}
Write-Output 'Windows spelling list tests passed in an isolated folder.'
