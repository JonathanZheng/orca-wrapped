# Rules for working in this repository

Each rule comes from a mistake made here. Where a check enforces it, the check is named.

## Before building for a store or registry
- Read its submission rules and run its validator before writing anything for it. The Claude plugin directory refuses scripts, page templates and fonts from organizations that are not Verified, which was found only after the full plugin had been prepared for it.
- A local validator may run only part of the checks. `claude plugin validate` passes the full plugin that the directory blocks. Check: `tests/directory.test.mjs`.

## Tests
- Break the thing a new test checks and watch the test fail. Two browser tests once passed with the feature broken.
- Saved results must not use a name that `.gitignore` covers, such as `summary.json`. Check: `tests/repository.test.mjs`.
- Run the suites from a fresh clone before pushing when you add files that tests read.
- A test that changes the machine, such as registering a file type, runs only behind its own opt-in variable and undoes the change.
- With `shell: true` on Windows, quote full paths only, and strip trailing backslashes. A quoted `"npm.cmd"` looks for npm in the current folder, and a trailing backslash escapes the closing quote.

## Pull requests
- Check that a pull request is still open before pushing to its branch. A fix pushed after a merge never reaches `main`.
