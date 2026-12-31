# Untied Type Windows development build

## Windows autocorrect list

The desktop preview contains 9,000 exact spelling pairs. These cover common school words, spelling by sound, missed or doubled letters, swapped letters and nearby keys. A given typo always has the same built-in replacement in this mode. For example, `tryping` maps to `typing` even when you meant `trying`. Save an override or choose **Keep spelling** in the desktop manager for a different preference.

Run `npm run check:windows-list` to verify the generated table. After reviewing changes to the common spelling rules, use `node scripts/prepare-windows-pairs.mjs --write` to refresh it and rerun `windows/test-personal-words.ps1`. The generator reads only the project dictionary and rules. Review new entries for names, regional spellings and shorthand before release.

On an English (US) Windows account, the desktop manager can supply spelling replacements to applications that use [Windows autocorrect](https://learn.microsoft.com/en-us/windows/win32/intl/about-the-spell-checker-api). Open the desktop manager and turn the switch on to opt in. Existing switch preferences are preserved. Try typing `thims` followed by Space in a plain text Notepad document with autocorrect enabled. The manager can stay closed. A program that only underlines errors or uses its own spelling service may ignore replacements.

The manager writes a separate UTF-16LE file at `%APPDATA%\Microsoft\Spelling\en-US\UntiedType-en-US.acl`. It includes common typos and desktop corrections, excluding entries marked **Keep spelling**. Those entries suppress our replacements only. The file contains readable spelling pairs. Windows and apps using its spelling service can access them. A managed Windows profile may roam. Avoid putting secrets in saved words. Untied Type does not see keystrokes or field contents in this mode. The app you're typing into controls whether its spelling service runs in any particular field.

Saving, editing, removing and importing words refreshes the list. Removing a custom override restores the built-in replacement. Switch **Off** before removing the manager to remove the generated list. Windows' own autocorrect settings and dictionaries stay unchanged. Some programs may need to reopen a document to pick up changes. If **Check setup** appears, the list may still contain previous corrections. The manager refuses to overwrite a file it cannot identify. This mode does not run the full context or phonetic engine.

To remove the desktop preview, switch it off first and close the window. Remove only the Untied Type shortcuts you created and the corresponding desktop version folder under `%LOCALAPPDATA%\Flowwrite`. Your private `flowwrite-personal.tsv` file remains there unless you choose to remove it. Leave Windows’ own spelling files in place.

## Native keyboard prototype

This Windows x64 prototype uses the Windows Text Services Framework and the same English frequency data, common corrections and slang list as Untied Type on the web. It attempts clear corrections on Space, with no suggestion menu. The native correction engine performs no network requests and retains no typed text. It checks the secure-mode flag at activation and before editing, and accepts explicitly declared plain-text or chat fields in compatible Windows apps. It skips protected or unclassified fields, including the default input scope, and active selections. The host app must provide accurate scope information. Applications such as Codex that expose only the default scope need separate compatibility testing before correction can be enabled in their text fields.

The development build is unsigned and has no end-to-end verification in the Codex composer or any other app. A build signed by a publisher trusted under the device's active code-integrity policy and an interactive test are required before installation.

When the manager detects the registered keyboard, it removes its Windows list to prevent duplicate corrections. A registration alone cannot confirm which keyboard a particular app has selected. The text service checks the focused context before reading and before committing an edit. It requires an allowed input scope across the ranges it reads. Focus notifications, paused Space presses and keyboard navigation reset the number of earlier words eligible for review.

## When correction pauses

The desktop switch saves your preference. Leaving a private field never turns a manually disabled keyboard back on. With correction enabled, the next Space in a supported writing field automatically checks that field again.

The keyboard first asks Windows for field information in a synchronous read-only session. This initial check does not read the text or load personal words. It passes Space through for password, PIN, private, numeric, unknown or mixed-purpose fields. It also skips secure mode, consoles, disabled or read-only controls, active selections and missing focus. A native password-style control can veto a misleading text scope. In a standard Windows dialog or Windows Forms window, Untied Type also checks the styles of visible controls in that window so a visible native password box pauses correction in neighboring fields.

The edit session repeats the checks before reading text and before writing a correction. The keyboard checks the cursor and the surrounding ranges. It drops the review count when a check fails. Apps must accurately label private fields. A custom sign-in page, private browser tab or sensitive message presented as ordinary writing cannot reliably be detected. Use the desktop **Off** switch for these cases.

## Verification commands

From the project directory, with an official Zig 0.15.2 executable, Node.js and the signed Microsoft Windows SDK resource compiler installed (or provide its path with `-ResourceCompiler`):

```powershell
& './windows/build.ps1' -Zig 'C:/path/to/zig.exe' -CompileOnly
& './windows/build.ps1' -Zig 'C:/path/to/zig.exe' -Wasi
npm test
```

`-CompileOnly` creates the Windows DLL, setup program, diagnostic programs, and dictionary under `qa/windows-build`. The build enables stack protection, validates consistent Untied Type product metadata, verifies ASLR, high-entropy ASLR, NX and the exact embedded read-only dictionary, and generates the third-party notices. It does not execute or register the native files. `-Wasi` runs the Windows spelling algorithm with undefined-behavior traps in a separate WebAssembly test sandbox, using the generated dictionary and 25,000 deterministic malformed-input mutations. These tests do not prove that the DLL can load or edit a live message box. The default build runs the native test and the Windows Text Services Framework diagnostic before linking the DLL and setup program.

## Desktop word manager

The source preview includes local scripts for developers. Review them first. If allowed by your device policy, use Windows PowerShell under its normal execution policy. If Windows blocks the launcher or scripts, keep protections on and use the browser editor.

```powershell
& './windows/create-desktop-shortcut.ps1'
```

Open **Untied Type** from the desktop or Windows Start menu.

The rename preserves the existing Flowwrite storage paths, registry preference, taskbar application ID and keyboard profile IDs. The installer relabels recognized desktop and Start menu shortcuts and refreshes an existing taskbar pin. It leaves the word list and backup files in place. Earlier Flowwrite JSON exports still work with **Import word backup**.

- Enter your spelling in **I type** and the one you want in **Change to**. Press Enter or select **Save correction**.
- To leave a spelling alone, fill in **I type** and choose **Keep spelling**.
- Select **Saved words** to hide or show the scrollable list. It opens automatically when you have words. Click a row or its pencil to change either spelling, then choose **Save changes**. Use **Cancel** or Escape to leave the entry unchanged.
- To remove an entry, select its pencil, choose **Delete**, check the word and select **Delete word**. On the keyboard, use the arrow keys in the list and press Enter to edit or Delete to open the confirmation.
- **Import word backup** merges an Untied Type JSON backup exported from the browser, preserving existing desktop choices.

The window can be closed after saving. Preferences are stored locally in the Windows user's `LocalAppData/Flowwrite/flowwrite-personal.tsv`. The manager validates records, serializes concurrent writes and replaces the preferences atomically. Renaming an entry cannot overwrite another word. If another window changes an entry while you edit it, cancel the edit and reopen the entry to see the new version. The keyboard checks for changes to personal words only after the field passes its privacy checks on Space. A malformed update leaves earlier in-memory preferences intact. Compatibility and reloading still need verification in a live signed text service.

Run `powershell.exe -NoProfile -STA -File ./windows/Flowwrite-words.ps1 -SelfTest` to test the WPF window using a synthetic word list and an isolated switch setting. Test images in `qa/desktop-ui-test-*` contain only test words.

Both shortcuts use the signed Windows Script Host GUI executable and a local JScript launcher to start the manager with its console hidden from process creation. The manager loads the built-in modules for its own PowerShell version, and normal execution and code-integrity policies apply. The hidden-launch regression is exercised by running `wscript.exe //nologo windows/Flowwrite-launch.js --self-test` and verifying the isolated UI test result.

The **Background autocorrect** switch saves its state in the current user's registry as the DWORD `AutocorrectEnabled` under `HKCU\Software\Flowwrite\Settings`. A new installation starts off and preserves existing switch settings on upgrade. The installed keyboard checks the value at each Space key and again before committing a correction. A missing, malformed or unreadable value in a host process pauses correction. While off, it passes Space through without reading or changing the typed text. Closing the word manager has no effect on the switch or keyboard's lifetime. Turning the switch back on resumes correction on the next Space in a compatible text field, provided Untied Type is the selected keyboard. The setting is independent of saved personal words, and the manager identifies when the keyboard is not installed.

Add `-Profile 'C:/path/to/flowwrite-words.json'` to generate the optional `flowwrite-personal.tsv` beside a development build. The keyboard uses it as a fallback if a per-user profile is absent. The base dictionary is embedded in the DLL's read-only data, covered by its eventual digital signature. Keep the personal files and backups private. Distribution builds must use a clean checkout without `-Profile`.

The registration helper has separate commands to register, check and unregister the Untied Type profile. It is not run by the build. Validate it in a development environment with the host's approved signing and code integrity configuration before distributing it.

## Signing and installation

Systems that enforce Smart App Control require a publisher certificate accepted by Windows when the unsigned executable is not otherwise trusted. See [Microsoft's signing guidance](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control).

For private signing, create an exact allowlisted package of the reviewed Windows build with:

```powershell
& './windows/prepare-private-signing.ps1'
```

This verifies the embedded dictionary and PE memory protections and records each original SHA-256 hash. No personal preferences, signing keys, or repository state are copied. The package is unsigned until the approved certificate authority issues a certificate and the publisher completes its identity verification. [SSL.com Individual Validated Code Signing](https://www.ssl.com/products/software-integrity/code-signing/iv/) and [Microsoft Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) are private-signing options with provider-specific eligibility and fees. A self-signed certificate cannot provide the required public trust.

After the owner enrolls the certificate with its approved cloud key adapter or hardware token, the Windows SDK SignTool can sign the allowlisted package using `windows/sign-private-build.ps1`. The script requires the approved certificate thumbprint, original manifest, and trusted Microsoft SignTool; it uses SHA-256 for signing and timestamping and verifies every resulting signature. A failed or partial signing set must be regenerated from a fresh verified build before retrying. Keep account login, identity documents, payment and signing credentials with the provider.

Sign the following files from the same compiled build with the approved issuer's Authenticode signing process, including a trusted timestamp.

- `Flowwrite.dll`
- `Flowwrite-setup.exe`
- `engine-test.exe`
- `tsf-probe.exe`
- `Flowwrite-words.ps1`, `personal-words.ps1`, `Flowwrite-launch.js`, `create-desktop-shortcut.ps1`, and `install-signed.ps1` for the full private-signing set.

Keep the generated dictionary, icon, wordmark and third-party notices beside these files. Obtain the expected publisher certificate thumbprint independently from the approved release's trusted publisher information. The installed keyboard reads the embedded dictionary. For a production release, the signed installer first stages the exact verified files in a new protected version directory under Program Files. The staging operation needs administrator approval and never registers the keyboard while elevated. Verify the installer signature and publisher before running it.

```powershell
# In an administrator Windows PowerShell session, from the signed package:
& './install-signed.ps1' -BuildDirectory '<signed package directory>' -PublisherThumbprint '<approved certificate thumbprint>' -Stage
# In your ordinary user Windows PowerShell session, from the staged folder:
& './install-signed.ps1' -BuildDirectory '<protected staged directory>' -PublisherThumbprint '<approved certificate thumbprint>'
```

The staging operation verifies signatures, version consistency, the embedded dictionary, icon and wordmark. It copies into an isolated folder, applies application-folder permissions and validates the copied files before exposing the new version. It does not modify Windows security policy. Production setup independently checks the trusted publisher of the required executables and companion scripts, and refuses writable or redirected application directories and files. The ordinary user registration runs the native spelling test and TSF diagnostic before registering. The desktop and taskbar shortcuts point at the protected signed release. Signature validation may perform certificate revocation checks. After registration, select Untied Type through the Windows input language menu and test live typing in the target application.

For private signed development tests only, use `install-signed.ps1 -Development -BuildDirectory '<signed package directory>' -PublisherThumbprint '<approved certificate thumbprint>'`. The development registration path still requires trusted, timestamped signatures, and is not a distributable production installer. Both production staging and registration need end-to-end testing with an actual signed build before release.

To uninstall a verified installed keyboard, run the signed `Flowwrite-setup.exe --uninstall` in the same ordinary Windows user session. Keep the saved per-user words unless the user explicitly chooses to remove them. Close apps using the keyboard before removing the protected program files. For an update, stage the new signed version first, unregister the old version and register the new one. Retain the last verified signed version for rollback if registration or compatibility validation fails.
