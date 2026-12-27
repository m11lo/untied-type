# Local word preferences shared by the desktop manager and the keyboard.
function Get-FlowwriteProfilePath {
    Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)) 'Flowwrite\flowwrite-personal.tsv'
}

function Get-FlowwriteSettingsKey {
    'Software\Flowwrite\Settings'
}

# Keep the background switch separate from personal words. The keyboard reads
# this same per-user value even when there is no settings window running.
function Read-FlowwriteAutocorrect([string]$KeyPath = (Get-FlowwriteSettingsKey)) {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($KeyPath, $false)
    if (!$key) { return $false }
    try {
        if ($key.GetValueNames() -notcontains 'AutocorrectEnabled') { return $false }
        if ($key.GetValueKind('AutocorrectEnabled') -ne [Microsoft.Win32.RegistryValueKind]::DWord) { return $false }
        $value = $key.GetValue('AutocorrectEnabled', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        return ($value -eq 1)
    } finally { $key.Dispose() }
}

function Invoke-FlowwriteSettingsWrite([string]$KeyPath,[scriptblock]$Edit) {
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $mutex = [Threading.Mutex]::new($false,"Local\FlowwriteSettings-$sid")
    $locked = $false
    try {
        try { $locked = $mutex.WaitOne(3000) } catch [Threading.AbandonedMutexException] { $locked = $true }
        if (!$locked) { throw 'Untied Type settings are busy. Please try again.' }
        $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($KeyPath)
        if (!$key) { throw 'Windows could not open your Untied Type settings.' }
        try { & $Edit $key } finally { $key.Dispose() }
    } finally {
        if ($locked) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

# A fresh installation must not publish personal spellings to the user's
# Windows spelling folder until the user turns the switch on.
# An isolated host process with a missing or inaccessible registry view must
# never infer permission to autocorrect from absence of a setting.
function Initialize-FlowwriteAutocorrect([string]$KeyPath = (Get-FlowwriteSettingsKey)) {
    Invoke-FlowwriteSettingsWrite $KeyPath {
        param($key)
        if ($key.GetValueNames() -notcontains 'AutocorrectEnabled') {
            $key.SetValue('AutocorrectEnabled', 0, [Microsoft.Win32.RegistryValueKind]::DWord)
        }
    }
}

function Set-FlowwriteAutocorrect {
    param([Parameter(Mandatory)][bool]$Enabled,
          [string]$KeyPath = (Get-FlowwriteSettingsKey))
    Invoke-FlowwriteSettingsWrite $KeyPath {
        param($key)
        $key.SetValue('AutocorrectEnabled', [int]$Enabled, [Microsoft.Win32.RegistryValueKind]::DWord)
    }
}

function ConvertTo-FlowwriteWord([string]$Text) {
    $word = $Text.Trim().Replace([char]0x2019, [char]0x27).ToLowerInvariant()
    if ($word.Length -gt 40 -or $word -cnotmatch "^[a-z]+('[a-z]+)?$" -or $word -in @('__proto__','constructor','prototype')) {
        throw 'Type one English word using letters and an optional apostrophe.'
    }
    $word
}

function Assert-FlowwriteLocalPath([string]$Path) {
    $volume = [IO.Path]::GetPathRoot($Path)
    if (!$volume -or [IO.DriveInfo]::new($volume).DriveType -ne [IO.DriveType]::Fixed) {
        throw 'Personal words require a local fixed drive.'
    }
    $directory = [IO.DirectoryInfo]::new([IO.Path]::GetDirectoryName($Path))
    while ($directory) {
        if ($directory.Exists -and ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'The words folder is a redirected location. Move it back to its normal local folder.'
        }
        $directory = $directory.Parent
    }
    if ([IO.File]::Exists($Path) -and ([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The words file is a redirected location. Your words have not been changed.'
    }
}

function Read-FlowwriteWords([string]$Path = (Get-FlowwriteProfilePath)) {
    Assert-FlowwriteLocalPath $Path
    $words = @{ Pairs = @{}; Keep = @{} }
    if (![IO.File]::Exists($Path)) { return $words }
    $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::Read -bor [IO.FileShare]::Delete))
    try {
        if ($stream.Length -gt 2MB) { throw 'The saved words file is too large.' }
        $reader = [IO.StreamReader]::new($stream, [Text.UTF8Encoding]::new($false,$true), $false)
        try {
            $count = 0
            while ($null -ne ($line = $reader.ReadLine())) {
                if (++$count -gt 20000 -or $line.Length -gt 512) { throw 'The saved words file is damaged or too large.' }
                $fields = $line.Split([char]9)
                if ($fields.Count -ne 3) { throw 'The saved words file is damaged.' }
                $from = ConvertTo-FlowwriteWord $fields[1]
                if ($from -cne $fields[1]) { throw 'The saved words file is damaged.' }
                if ($fields[0] -ceq 'personal' -and $fields[2]) {
                    $to = ConvertTo-FlowwriteWord $fields[2]
                    if ($to -cne $fields[2]) { throw 'The saved words file is damaged.' }
                    $words.Pairs[$from] = $to
                } elseif ($fields[0] -ceq 'personal-keep' -and $fields[2] -ceq '') {
                    $words.Keep[$from] = $true
                } else { throw 'The saved words file is damaged.' }
            }
        } finally { $reader.Dispose() }
    } finally { $stream.Dispose() }
    # "count" and "keys" are valid spellings and shadow hashtable members.
    # PSBase always addresses the collection, including when those words exist.
    if ($words.Pairs.PSBase.Count -gt 10000 -or $words.Keep.PSBase.Count -gt 10000) { throw 'There are too many saved words.' }
    return $words
}

function Read-FlowwriteWordBackup([string]$BackupPath) {
    if ([IO.Path]::GetExtension($BackupPath) -ine '.json') { throw 'Choose a word backup in JSON format.' }
    $stream = [IO.File]::Open($BackupPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
    try {
        if ($stream.Length -gt 2MB) { throw 'Choose a word backup in JSON format smaller than 2 MB.' }
        $reader = [IO.StreamReader]::new($stream, [Text.UTF8Encoding]::new($false,$true), $true)
        try { $json = $reader.ReadToEnd() } finally { $reader.Dispose() }
    } finally { $stream.Dispose() }
    $backup = ConvertFrom-Json -InputObject $json -ErrorAction Stop
    $numericVersion = $backup.version -is [int] -or $backup.version -is [long] -or $backup.version -is [double] -or $backup.version -is [decimal]
    if ($backup -isnot [pscustomobject] -or !$numericVersion -or $backup.version -ne 1 -or
        $backup.keep -isnot [Array] -or $backup.pairs -isnot [pscustomobject]) {
        throw 'This is not a supported word backup.'
    }
    $properties = @($backup.pairs.PSObject.Properties)
    if ($backup.keep.Count -gt 10000 -or $properties.Count -gt 10000) { throw 'This backup has too many words.' }
    $words = @{ Pairs = @{}; Keep = @{} }
    foreach ($word in $backup.keep) {
        if ($word -isnot [string] -or $word -cne $word.Trim()) { throw 'The backup contains an invalid word.' }
        $words.Keep[(ConvertTo-FlowwriteWord $word)] = $true
    }
    foreach ($pair in $properties) {
        if ($pair.Value -isnot [string] -or $pair.Value -cne $pair.Value.Trim() -or $pair.Name -cne $pair.Name.Trim()) {
            throw 'The backup contains an invalid correction.'
        }
        $from = ConvertTo-FlowwriteWord $pair.Name
        $to = ConvertTo-FlowwriteWord $pair.Value
        $words.Pairs[$from] = $to
    }
    return $words
}

function Update-FlowwriteWords {
    param([Parameter(Mandatory)][ValidateSet('Save','Keep','Remove','Import')][string]$Action,
          [string]$From,
          [string]$To,
          [string]$BackupPath,
          [switch]$NewOnly,
          [string]$OriginalWord,
          [string]$OriginalReplacement,
          [string]$Path = (Get-FlowwriteProfilePath))
    if ($Action -eq 'Import') {
        $incoming = Read-FlowwriteWordBackup $BackupPath
    } else { $fromWord = ConvertTo-FlowwriteWord $From }
    if ($Action -eq 'Save') {
        $toWord = ConvertTo-FlowwriteWord $To
        if ($fromWord -ceq $toWord) { throw 'Use Keep spelling if you want this word left alone.' }
    }
    if ($OriginalWord) {
        if ($NewOnly -or $Action -eq 'Import') { throw 'Invalid edit request.' }
        $original = ConvertTo-FlowwriteWord $OriginalWord
        if ($Action -eq 'Remove' -and $original -cne $fromWord) { throw 'Invalid removal request.' }
    }
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $mutex = [Threading.Mutex]::new($false, "Local\FlowwriteWords-$sid")
    $locked = $false
    $temp = $null
    try {
        try { $locked = $mutex.WaitOne(3000) } catch [Threading.AbandonedMutexException] { $locked = $true }
        if (!$locked) { throw 'Your words are busy. Please try again.' }
        $words = Read-FlowwriteWords $Path
        # Check the snapshot under the same lock as the write. A second window
        # may have changed either side of a rename since the pencil was clicked.
        if ($OriginalWord) {
            $unchanged = if ($OriginalReplacement) {
                $words.Pairs[$original] -ceq $OriginalReplacement -and !$words.Keep.ContainsKey($original)
            } else {
                $words.Keep.ContainsKey($original) -and !$words.Pairs.ContainsKey($original)
            }
            if (!$unchanged) { throw 'This word changed elsewhere. Cancel and reopen it from Saved words.' }
        }
        if (($NewOnly -or ($OriginalWord -and $original -cne $fromWord)) -and
            ($words.Keep.ContainsKey($fromWord) -or $words.Pairs.ContainsKey($fromWord))) {
            throw 'Already saved. Use the pencil in Saved words to edit it.'
        }
        if ($OriginalWord -and $original -cne $fromWord) {
            $words.Pairs.Remove($original)
            $words.Keep.Remove($original)
        }
        switch ($Action) {
            'Save' { $words.Keep.Remove($fromWord); $words.Pairs[$fromWord] = $toWord }
            'Keep' { $words.Pairs.Remove($fromWord); $words.Keep[$fromWord] = $true }
            'Remove' { $words.Pairs.Remove($fromWord); $words.Keep.Remove($fromWord) }
            'Import' {
                # The current desktop choices take precedence over an older backup.
                foreach ($word in $incoming.Keep.PSBase.Keys) {
                    if (!$words.Keep.ContainsKey($word) -and !$words.Pairs.ContainsKey($word)) { $words.Keep[$word] = $true }
                }
                foreach ($word in $incoming.Pairs.PSBase.Keys) {
                    if (!$words.Keep.ContainsKey($word) -and !$words.Pairs.ContainsKey($word)) { $words.Pairs[$word] = $incoming.Pairs[$word] }
                }
            }
        }
        if ($words.Pairs.PSBase.Count -gt 10000 -or $words.Keep.PSBase.Count -gt 10000) { throw 'Your word list is full.' }
        $directory = [IO.Path]::GetDirectoryName($Path)
        [void][IO.Directory]::CreateDirectory($directory)
        Assert-FlowwriteLocalPath $Path
        $temp = [IO.Path]::Combine($directory, "words-$([Guid]::NewGuid().ToString('N')).tmp")
        $lines = [Collections.Generic.List[string]]::new()
        foreach ($word in ($words.Keep.PSBase.Keys | Sort-Object)) { $lines.Add("personal-keep`t$word`t") }
        foreach ($word in ($words.Pairs.PSBase.Keys | Sort-Object)) { $lines.Add("personal`t$word`t$($words.Pairs[$word])") }
        $content = if ($lines.Count) { ($lines -join "`n") + "`n" } else { '' }
        $bytes = [Text.UTF8Encoding]::new($false).GetBytes($content)
        $stream = [IO.File]::Open($temp, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
        if ([IO.File]::Exists($Path)) {
            $backup = [IO.Path]::Combine($directory, "words-$([Guid]::NewGuid().ToString('N')).bak")
            [IO.File]::Replace($temp,$Path,$backup)
            # The prior content is retained by Replace until the transaction succeeds.
            try { [IO.File]::Delete($backup) } catch { }
        } else { [IO.File]::Move($temp,$Path) }
        $temp = $null
        return $words
    } finally {
        if ($temp -and [IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
        if ($locked) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

# Windows reads secondary .acl files in the user's spelling folder. This is
# a list of replacements, never a keyboard listener. Only context-free edits
# belong here. The first spelling on each line is the desired replacement.
function Get-FlowwriteWindowsPairs($Words) {
    $rows = @'
this thims thsi tihs htis thhis thjis thiis thios
also aslo alos laso allso alsso
young yonug yuong yougn
I'm ikm iim im
go gi
I've ive
available avadable avalable avaliable availible availabel avaiable availiable avilable avialable
typing tryping typping typign typng tpying typinh tryeping
dyslexia dyselxia dysleixa dyslexai dislexia dyslexsia
dyslexic dyselxic dislexic
just ust jsut jjust jjst
the teh hte tthe thhe
they thye ythey
and adn nad aand annd
their thier theri
there tehre therre
then tehn thne
them thme tehm
these tehse tese thse
that taht thta htat
through thorugh throuhg throught
though thouhg
think thikn tihnk thnik
things thigns thnigs
thing thign thimg
thought thougth thoght
what waht whta hwat
when wehn whne
where whre wehre whree wherre
which whcih wich whihc
with wiht wtih wwith woth
without wihtout withotu wihout
would woudl woud wuld woulld
could coudl coud culd
should shoudl shoud shuld
something somthing somethign soemthing somethng
sometimes sometiems somtimes
someone somone soemone
some soem smoe
myself myslef mysefl
really realy relly raelly reallly
always alwyas awlays alwasy allways
because becuase beacuse becasue becuse becaus becuasee becouse
about abotu abuot baout abouut
from frmo ffrom
your yuor yoru
you yuo oyu yyou
have ahve hvae haev
like liek lkie ilke
make amke maek
many mnay
want wnat watn awnt
need ened neeed
know knwo konw
never nveer nevre
every evry evey
everything evrything everythign everyting everthing
everyone evryone everyoen
everywhere evrywhere everywere
right rigth rihgt
after afetr aftre
before beofre befor bfore
first fisrt frist
another anohter antoher
again agian agaiin
already alreayd aready
easy esay
easily easly easliy
especially especialy espcially
time tiem tmie
school shcool schol scool scholl
work wrok wokr
homework homewrok homwork
assignment assigment asignment assiggment assignemnt assignmet assingment assisgnment
assignments assigments asignments assingments
question qustion quesiton questoin
answer anwser answr asnwer
sentence sentnce sentance sentnece setnence sentense
paragraph paragrpah pargraph paragaph
writing writeing writting wirting writng
write wriet wirte
written writen
reading raeding readign
learning learnign learing
English engilsh englsih
spelling speling spellling speilling spellign
misspelled mispelled misspeled mispeled
mistake msitake misatke mistkae mistke
mistakes misatkes msitakes mistkaes mistkes
correct corect correcf corrext correcr
correctly corectly correctyl correclty
correction corection corretcion
autocorrect autocorect autocorret auotcorrect
automatically automaticly automaticaly automattically
instantly instantyl instanly
change chnage chage chaneg cahnge
changes chnages chages
instead isndtead instaed insted
example exampel exmaple exapmle
explain explian expalin
exactly exactaly exactualy exaclty exactlly
actually acctually actaully acutally actualy acctualy
actually actully
usually usuallly usally usualy
definitely definately definatly definetly definitly defintely definetely
different diffrent diferrent diferent
difficult dificult diffcult
important imporant importnat
possible possable posible
problem probelm proplem
problems probelms proplems
please pelase plsase pleae plese
continue contiune coninue contine contiue contiuee
remember remeber rember remmeber
forgot frogot fogot
forget froget
supposed suppsoed suppossed suppoed suposed
intentionally intentally intentially intentionallyy intentionaly
original origianl orginal
either eitehr eiher
friend freind freindd
friends freinds
believe beleive belive
receive recieve receve
achieve acheive
separate seperate seprate
separately seperately
tomorrow tommorow tomorow tommorrow
yesterday yesturday
weird wierd
occurred occured
address adress addres
business buisness busines
necessary neccessary necesary neccesary
existence existance
exist exsist
successful succesful successfull
experience experiance expirience
information infomation informaiton
beginning begining
together togther togehter
people peopel poeple pepole
probably probaly probabally
obviously obvioulsy obviosly
realistically realisticly
keyboard keybaord keybord keyboad
computer computor compter
background backgroud backround
security securty secuirty
design desighn desgin deisgn
designs desighns desgins
feature feautre feture
features feautres fetures
language langauge lanuage
beautiful beautifull beatiful
tomorrow tomrrow
library libary
research reserach
science scince sceince
history histroy
environment enviroment
education educaiton
doesn't doesnt
don't dont
didn't didnt
isn't isnt
aren't arent
wasn't wasnt
weren't werent
wouldn't wouldnt
shouldn't shouldnt
couldn't couldnt
haven't havent
hasn't hasnt
hadn't hadnt
you're youre
they're theyre
you've youve
we've weve
they've theyve
you'll youll
they'll theyll
that's thats
there's theres
'@
    $pairs = @{}
    foreach ($row in $rows.Split([char]10)) {
        $parts = $row.Trim().Split(' ')
        for ($i=1; $i -lt $parts.Length; $i++) {
            $pairs.Add($parts[$i], $parts[0])
        }
    }
    foreach ($from in $Words.Pairs.PSBase.Keys) {
        $to = $Words.Pairs[$from]
        if ($to -ceq $from) { $pairs.Remove($from); continue }
        if ($to -cin @("i'm","i've","i'll","i'd")) { $to = "I" + $to.Substring(1) }
        $pairs[$from] = $to
    }
    foreach ($from in $Words.Keep.PSBase.Keys) { $pairs.Remove($from) }
    return $pairs
}

function Get-FlowwriteWindowsFolder {
    $roaming = [Environment]::GetFolderPath([Environment+SpecialFolder]::ApplicationData)
    if (!$roaming) { throw 'Windows could not locate your spelling folder.' }
    return [IO.Path]::Combine($roaming,'Microsoft','Spelling','en-US')
}

function Get-FlowwriteListDigest([byte[]]$Bytes) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','') }
    finally { $sha.Dispose() }
}

# Serialize refreshes from multiple windows and always re-read the current
# preference and word list under the lock. Never write default.acl, .dic or
# .exc. Refuse to replace an unknown file or erase someone else's changes.
function Sync-FlowwriteWindowsList {
    param([Parameter(Mandatory)][string]$Folder,
          [Parameter(Mandatory)][string]$ProfilePath,
          [Parameter(Mandatory)][string]$KeyPath,
          [switch]$Registered)
    $target = [IO.Path]::Combine($Folder,'UntiedType-en-US.acl')
    Invoke-FlowwriteSettingsWrite $KeyPath {
        param($key)
        $enabled = Read-FlowwriteAutocorrect -KeyPath $KeyPath
        $useList = $enabled -and !$Registered
        Assert-FlowwriteLocalPath $target
        $observed = $null
        if ([IO.Directory]::Exists($target)) { throw 'The Windows spelling path is occupied.' }
        if ([IO.File]::Exists($target)) {
            if ([IO.FileInfo]::new($target).Length -gt 2MB) { throw 'Unexpected Windows spelling file.' }
            $observed = Get-FlowwriteListDigest ([IO.File]::ReadAllBytes($target))
            if ($observed -cne $key.GetValue('WindowsListHash','') -and
                $observed -cne $key.GetValue('PendingListHash','')) {
                throw 'The Untied Type spelling list was changed outside the app.'
            }
        }
        if (!$useList) {
            if ($observed) { [IO.File]::Delete($target) }
            $key.DeleteValue('WindowsListHash',$false)
            $key.DeleteValue('PendingListHash',$false)
            return $enabled
        }

        $pairs = Get-FlowwriteWindowsPairs (Read-FlowwriteWords $ProfilePath)
        $lines = [Collections.Generic.List[string]]::new()
        foreach ($from in ($pairs.PSBase.Keys | Sort-Object)) {
            $lines.Add("$from|$($pairs[$from])")
        }
        # The Windows spelling service requires a UTF-16LE byte order mark.
        $bytes = [Text.Encoding]::Unicode.GetBytes([string][char]0xFEFF + ($lines -join "`r`n") + "`r`n")
        $digest = Get-FlowwriteListDigest $bytes
        if ($digest -cne $observed) {
            [void][IO.Directory]::CreateDirectory($Folder)
            Assert-FlowwriteLocalPath $target
            $temp = [IO.Path]::Combine($Folder,"UntiedType-$([Guid]::NewGuid().ToString('N')).tmp")
            $stream = [IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
            try {
                try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) }
                finally { $stream.Dispose() }
                # Keep both digests until publication succeeds so an interrupted
                # update can be recovered on the next launch.
                if ($observed) { $key.SetValue('WindowsListHash',$observed) }
                $key.SetValue('PendingListHash',$digest)
                if ($observed) {
                    # PowerShell casts a null third argument to an empty path.
                    $backup = "$temp.bak"
                    [IO.File]::Replace($temp,$target,$backup)
                    [IO.File]::Delete($backup)
                } else { [IO.File]::Move($temp,$target) }
            } finally { if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) } }
        }
        if ($key.GetValue('WindowsListHash','') -cne $digest) { $key.SetValue('WindowsListHash',$digest) }
        $key.DeleteValue('PendingListHash',$false)
        return $enabled
    }
}
