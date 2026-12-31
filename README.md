# Untied Type

Untied Type helps with English spelling as you type. Open the browser editor to try context and sound-based corrections. On Windows, the optional desktop manager supplies a list of spelling fixes to compatible US English apps.

**[0.1.0 source preview](docs/preview.md)** · The full Windows keyboard is unsigned and experimental. No signed installer or mobile keyboard is included.

## Run

Use Node.js 24. The editor needs no npm dependencies.

```sh
npm test
npm start
```

Open http://127.0.0.1:4173/. Static production files are in `dist`. The development server binds to loopback and serves only the verified application assets. Production requires an approved HTTPS static host that applies the response-header configuration in `dist/_headers`.

## Security

Read the [security policy](SECURITY.md) and [release verification and security controls](docs/security-release.md) before distributing builds. The repository and build pipeline must satisfy the release gates before public distribution.

The security checks are available without running a native keyboard:

```sh
npm run security:assets
npm ci --prefix qa/browser --ignore-scripts
npm run security:lint
npm audit --prefix qa/browser --audit-level=moderate
npm run security:inventory
npm test
```

The browser editor uses no server database or user accounts. The browser verifies the dictionary and directly loaded script and stylesheet, blocks further network connections after dictionary initialization, and clears draft writing when the page is left. Saved personal preferences remain local.

## Code signing policy

Untied Type is preparing to apply for free code signing through [SignPath.io and SignPath Foundation](https://signpath.org/). Acceptance and trusted signing are pending. A release must identify its publisher, source commit, verified build and signing status. The repository owner is responsible for maintaining and reviewing the source and approving signing requests. Any future contributors' changes must be reviewed by a maintainer before release. See the [security and release verification policy](docs/security-release.md) for signing controls and the [Windows instructions](windows/README.md) for installation and removal.

## Privacy policy

Untied Type processes writing locally. The correction engine does not transmit writing, dictionaries of personal word choices, or usage telemetry to another system. The browser requests the bundled public dictionary from the same website when it starts. The host may process ordinary request metadata; Untied Type contains no tracking SDK or account service. Personal words remain in the browser or the user's Windows profile. When the Windows word list is enabled, Windows and participating applications have access to those spelling pairs. A managed profile may roam between devices. Backups and writing are saved to local files only when requested. See [data protection and retention](docs/security-release.md#web-architecture-and-data-protection) for how to manage local data.

## Native input

The [Windows development build](windows/README.md) contains an experimental text service for compatible Windows apps. It is unsigned and still needs testing in a live message box. The [native input plan](docs/native-input-design.md) covers the Windows prototype and a proposed iPhone keyboard.

For the local Windows word manager, run `windows/create-desktop-shortcut.ps1` in PowerShell and open **Untied Type** from the desktop or Start menu. Add a correction or keep a spelling. Select **Saved words** at the bottom to show or hide your list. Click a word or its pencil to edit or delete it. The manager starts off for new users. Turn on the switch to share corrections with Windows autocorrect in compatible apps. See [Windows behavior and removal](windows/README.md#windows-autocorrect-list). The separate full keyboard requires trusted signing.

## How spelling works

The editor can recover a missing letter even when two other letters have traded places. For example, `asignmnet` becomes `assignment`. It also checks for two missing letters, a swapped pair with an extra or nearby key, and a missing letter plus a nearby key. The engine considers how the keys fit, the surrounding words and the competing spellings. A clear single typo usually takes priority.

Sentence clues apply to unrecognised spellings. For example, `one epncil` becomes `one pencil` and `two epncil` becomes `two pencils`. Typing `two pencil` leaves those words alone. With too little context, two possible spellings can still produce a wrong guess. Use Undo or save your preferred spelling in **My words**.

The editor also checks familiar word endings against the dictionary. For example, the same spelling pattern can correct `acheive`, `acheived` and `acheiving`. Short sound-based guesses need more evidence. Typing `kud` on its own leaves it alone, and completing `kud you` gives `could you`. For longer words outside the main search index, the editor checks for a unique match involving a repeated letter, a vowel or a swap.

The editor keeps strong negative endings ahead of phrase guesses. It restores `couldn` to `couldn't` and leaves less clear forms such as `cany` alone. Undo restores the original letters even if the next word changed the first guess. The editor skips the rejected guess once more in the same session. Use **Keep spelling** for a lasting choice.

The engine bundles 82,834 dictionary words and 60,000 common word pairs from SymSpell frequency dictionaries. It ranks candidates using nearby keys on the English QWERTY layout, missing and extra letters, swapped letters, and word pairs from the sentence. It also checks doubled letters and spelling patterns such as `f` for `ph`. Frequent two-letter words can be recovered from adjacent keys, as in `gi` to `go`. When a correction is uncertain, the editor can wait for more words without interrupting typing. Context only helps choose the intended spelling of an unrecognized word. Recognized words and names, including `nor`, `no`, `form` and `Greta`, keep their spelling even in unusual sentences. Explicit personal corrections remain under the user's control.

No typed text is sent to a spelling service. A dictionary asset is fetched from the same origin at startup. The hosting platform may require owner authentication. Writing is in memory only, and can be copied or downloaded. Personal word preferences are stored under `flowwrite.profile.v1` in localStorage. They are device/browser-local, not synced. Export/import JSON backups provide a user-controlled durable copy. Clearing site data can remove local preferences. Invalid or newer-version stored data is not overwritten. Imports are additive; existing choices win conflicts. Writes use Web Locks when supported to serialize concurrent tabs.

When you correct the same close typo the same way twice in the writing box, Untied Type can use it in later corrections. Strong sentence clues can still favor another word. The app learns from your edit, including when you fix a wrong guess, and does not count its own suggestions as evidence. Only short spelling pairs and their counts are stored locally under `flowwrite.typing-patterns.v1`. Learned patterns can be removed under **My words** or by undoing a fix from a pattern. Backups include the patterns alongside manually saved words.

Untied Type keeps a bounded queue of up to eight recent unresolved or tentative corrections while you continue typing. Clearer neighboring words can resolve an earlier typo, including when a newly corrected word supplies the context. For example, `ti ` can first become `to `, and then become `it is ` when you complete `is`. Typing `to` itself leaves it as `to`. `do you no teh answer` becomes `do you no the answer` on a word boundary. Undo restores the previous spelling and keeps later writing intact.

Extra adjacent keystrokes receive their own spelling evidence, including when a key between two intended letters creates a nonword. For instance, `ikm` becomes `I'm`, `gpo` becomes `go`, and `thwe` becomes `the`. The ranker retains a strong substitution or transposition when a deletion would be a worse explanation.

When a word contains the right letters in the wrong order, Untied Type considers frequent words with those same letters. Close swaps such as `yonug` → `young` and `Aslo` → `Also` can be fixed on Space. When two letter orders are plausible, the next word can settle it, as in `hwo are` → `who are` and `hwo to` → `how to`.

Open **My words** or **Add a correction**, enter what you type and what you mean, then save. The saved spelling takes effect on the next Space or punctuation and is available while the main dictionary loads. Joined shorthand such as `alot` and `ofcourse` is preserved, alongside valid compound words. Untied Type keeps the user's word count and leaves missing words for the user to add.

Untied Type restores unambiguous apostrophes in common contractions such as `ive` → `I've`, and hyphens in standard spellings such as `selfesteem` → `self-esteem`. Real words such as `its`, `ill`, `lets`, `cant` and `wont` keep their spelling. It capitalizes the first completed word after a sentence-ending mark, with exceptions for titles, initials, abbreviations, and numbered lists. Press **Backspace** immediately after a fix to restore what you typed and keep the space.

Sound-based spelling uses estimated English pronunciation for the typed word and compares it with CMUdict pronunciations for over 31,000 frequent dictionary words. It ranks candidates with nearby written context and keeps the existing spelling evidence for clear keyboard mistakes. Examples include `avadable` → `available`, `nolej` → `knowledge`, and `fiziks` → `physics`. The pronunciation data is generated from a pinned version of [Carnegie Mellon University's pronunciation dictionary](https://github.com/cmusphinx/cmudict) by `scripts/prepare-phonetics.mjs`, also called by the main data-preparation script. Its licence is in `dist/data/CMUDICT-LICENSE.txt`. The model runs locally and can wait for more context when several interpretations fit.

## Verification

`npm test` covers edit variants, context ranking, slang/valid-word preservation, explicit learning, range-safe undo, data validation, reload persistence, additive imports, storage errors, a held-out spelling set and a desktop performance bound. See the [preview checks](docs/preview.md#what-to-verify) for scope and limitations.

To run the optional browser checks on Windows with Microsoft Edge installed in its default location, run these commands from the repository root.

```sh
npm ci --prefix qa/browser --ignore-scripts
node qa/browser-personal.mjs
node qa/browser-punctuation.mjs
node qa/browser-phonetic.mjs
node qa/browser-security.mjs
```

Testing in Safari on iPhone and iPad and with a physical iPad keyboard remains a device validation step. The browser editor only changes text in its own writing box.

## License and data credits

Original project code is provided under the [MIT license](LICENSE). Third-party data and tools retain their own licenses. Keep the notices in [Credits](dist/credits.html) and [the data directory](dist/data) with derived distributions.

SymSpell frequency dictionaries: https://github.com/wolfgarbe/SymSpell, Wolf Garbe, MIT (notice in `dist/data/SYMSPELL-LICENSE.txt`). Frequency dictionary sources include Google Books Ngram (CC BY 3.0) and SCOWL (see `dist/credits.html`). `scripts/prepare-data.mjs` retrieves and transforms the datasets; it is not needed to run the application.

Typing-error categories are described by [MacKenzie and Soukoreff](https://www.yorku.ca/mack/nordichi2002-shortpaper.html). The Aspell misspelling set from [Roger Mitton's corpora](https://titan.dcs.bbk.ac.uk/~roger/corpora.html) provides a separate word-level verification sample. Sentence and typing behavior are checked by the project's tests.
