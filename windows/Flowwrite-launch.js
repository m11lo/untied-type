// Windows Script Host's GUI executable starts the local desktop app without a console.
// It uses the ordinary Windows PowerShell execution and code-integrity policies.
var shell = new ActiveXObject('WScript.Shell');
var files = new ActiveXObject('Scripting.FileSystemObject');
var selfTest = WScript.Arguments.length === 1 && WScript.Arguments.Item(0) === '--self-test';

if (WScript.Arguments.length && !selfTest) {
    WScript.Quit(2);
}

try {
    var folder = files.GetParentFolderName(WScript.ScriptFullName);
    var manager = files.BuildPath(folder, 'Flowwrite-words.ps1');
    var powershell = files.BuildPath(files.GetSpecialFolder(0).Path, 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    if (!files.FileExists(manager) || !files.FileExists(powershell)) {
        throw new Error('The Untied Type desktop files are missing.');
    }
    var command = '"' + powershell + '" -NoProfile -STA -WindowStyle Hidden -File "' + manager + '"';
    if (selfTest) command += ' -SelfTest';
    // SW_HIDE is applied at process creation, before PowerShell can show a console.
    var result = shell.Run(command, 0, true);
    if (result !== 0 && !selfTest) {
        shell.Popup('Untied Type could not open. Please reopen it from the desktop shortcut.', 0, 'Untied Type', 16);
    }
    WScript.Quit(result);
} catch (error) {
    if (!selfTest) shell.Popup('Untied Type could not start: ' + error.message, 0, 'Untied Type', 16);
    else if (/cscript\.exe$/i.test(WScript.FullName)) WScript.Echo(error.description || error.message || error.number);
    WScript.Quit(1);
}
