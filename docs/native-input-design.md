# Untied Type native keyboard design

## First use

The first release targets ordinary editable fields in compatible Windows desktop applications and a future iPhone keyboard extension. Test chat and document editing directly in the target application. Managed iPads require separate administrator-approved installation and physical keyboard compatibility checks.

Pressing Space is the main interaction. When Untied Type is active and a completed word has a clear correction, update the word on that Space press, keep the space, and leave the cursor ready for the next word. The user can keep typing in the current app without opening Untied Type, pressing a separate correction button, or waiting until the message is finished. When the intended word is unclear, keep the text and offer a suggestion if the platform supports it.

## Build sequence

1. **Windows feasibility test.** Use a small native text service based on Microsoft's Text Services Framework. Prove that the service can see a completed word beside the cursor in the actual desktop chat, edit only that word, and leave the cursor in the right place. Verify that turning the service off returns to regular input. Stop before integrating the full engine if the target field cannot safely support these edits.
2. **iPhone feasibility test.** Build a UIKit custom keyboard extension in a small app. Install a signed build on an iPhone and select it through Keyboard settings. Confirm that supported message boxes accept input, a word replacement, and undo. Use Xcode on a Mac or macOS build runner. For remote delivery to the phone, use an authorized Apple Developer team and TestFlight.
3. **Correction rules.** Use the web engine's bundled English word and phrase data, rule behavior, and test fixtures as the reference. Both native versions should pass the same examples. Limit automatic changes to confident spelling errors on a space or punctuation. Leave recognized words such as `fish` alone regardless of neighboring words. Preserve joined shorthand, slang, selected text, and formatting. Keep the existing web version available during these tests.
4. **Personal words.** Keep explicit personal corrections and protected spellings on the device. Reuse Untied Type's versioned word-list format for import and export. Use an opt-in transfer before considering any automatic sync. Run the iPhone keyboard with Full Access off for the first version. Keep corrections local on Windows as well.

## Release checks

- Type `gonna mark this assiggment` directly into each target chat. Press Space once and verify `assignment ` is already in the field before typing `rn`. Check that the caret stays after the space and undo preserves subsequent writing.
- Switch to another supported app with Untied Type selected. Repeat the Space test directly in its text field without opening an Untied Type window or pressing any correction button.
- Test `im dainh prty godo ` and verify the resulting text is `im doing pretty good `. Check that an uncertain guess stays optional.
- Type `thims ust ` and verify `this just ` appears as the words are finished. Test the same shortened spelling in a sentence where a different word fits better.
- Make the same spelling edit twice by typing normally, including one case where Untied Type guessed the wrong word. Verify the next occurrence uses the personal spelling on Space. Test persistence after restarting, Undo, and a sentence with strong clues for a different word. The browser prototype already covers these checks. The native keyboard releases still need their own learning and storage integration.
- With a signed build, use synthetic input in a test window. Type `thims ` in ordinary text, a password field, a PIN field, an explicitly private field, and another ordinary chat box. Only the two supported writing fields should become `this `. Confirm one Space throughout and no private text reads or edits. Repeat with the switch off and check that every field stays unchanged.
- Test a visible native password control alongside a normal field in a login dialog. Both must stay untouched. Close the dialog and verify automatic resume in a supported writing field. Repeat with an active text selection, a disabled field, an unknown scope and focus changing before the edit finishes.
- Use a normal typing pace, paste, cursor movement, and repeated Space presses. Check keyboard layout and readability on the phone and verify that the spelling check adds no perceptible delay.
- Verify both targets on their actual platforms before describing them as working. Apple secure fields and apps that reject third-party keyboards are outside the iPhone keyboard's coverage.

## References

- [Microsoft Text Services Framework](https://learn.microsoft.com/en-us/windows/win32/tsf/using-text-services-framework)
- [Apple custom keyboard extension](https://developer.apple.com/documentation/uikit/creating-a-custom-keyboard)
- [Apple keyboard access and privacy](https://developer.apple.com/documentation/uikit/configuring-open-access-for-a-custom-keyboard)
- [Apple Xcode requirements](https://developer.apple.com/xcode/system-requirements/)
- [Apple TestFlight](https://developer.apple.com/testflight/)
