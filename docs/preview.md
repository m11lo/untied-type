# Untied Type 0.1.0 source preview

This preview is for testing the English editor and the US English Windows word list. It contains source code and public assets. No signed Windows keyboard, installer or iOS app is being distributed.

## Try it locally

1. Use Node.js 24 and run `npm start` from the project directory.
2. Open [the local editor](http://127.0.0.1:4173/). Wait for the dictionary to load.
3. Type `aslo` and press Space. The word should become `also`. Press Backspace immediately to undo a fix.
4. Save or copy any writing you want to keep before leaving. Stop the local server with Ctrl+C.

Use a consistent URL and browser for saved words. The browser and the Windows manager store their settings separately. The editor does not correct other pages.

## Windows

The optional [desktop manager](../windows/README.md#desktop-word-manager) manages corrections for apps that support Windows autocorrect. Review the code before running scripts. Respect all Windows and organization security policies. If a security policy blocks a file, stop and use the browser editor.

A new manager profile starts with background corrections off. Switch on to let Windows access the spelling pairs. Close the manager and type `thims` followed by Space in a plain text Notepad document with US English autocorrect enabled. Check for `this `. Apps with independent spelling services can behave differently.

The Windows list contains readable word pairs. The application receiving input controls where Windows autocorrect runs. Keep sensitive information out of saved words. See [storage and removal](../windows/README.md#windows-autocorrect-list).

## What to verify

Run `npm test`, `npm run security:assets` and `npm run security:inventory`. The [security workflow](../.github/workflows/security.yml) also checks the browser, dependencies, native engine and private data controls. Test data should always be fictional. See [how to report a security issue](../SECURITY.md).

The native Windows keyboard remains experimental. Installation requires a trusted signature and compatible text fields. Verify signed installation, removal, secure and unclassified fields, fast typing, pause and undo on each target app before describing that app as supported. A successful source build alone cannot establish compatibility.

## Code signing policy

No signed release is available. See the [code signing policy](../README.md#code-signing-policy) for the approval process and status.
