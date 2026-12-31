# Rules for working in this repository

Each rule comes from a mistake made here. Where a check enforces it, the check is named.

## Before building for a store or registry
- Read its rules before writing anything for it, then run its validator on the smallest folder that could work before building further.
- The directory's portal may enforce more than its checklist says. It refused scripts, page templates and fonts from an organization that is not Verified, which the checklist did not mention, and this was found only after the full plugin had been prepared.
- A local check is not the portal's. `claude plugin validate` passes the full plugin that the portal blocks, and `tests/directory.test.mjs` only holds the rules we know about.

## Tests
- Break the thing a new test checks and watch the test fail. Two browser tests once passed with the feature broken.
- Saved results must not use a name that `.gitignore` covers, such as `summary.json`. Check: `tests/repository.test.mjs`.
- Run the suites from a fresh clone before pushing when you add files that tests read.
- Every line and branch a change adds runs in a test. A half run line once passed Codecov's default patch check. Check: `codecov/patch`, set to 100% in `codecov.yml`.
- A test that changes the machine, such as registering a file type, runs only behind its own opt-in variable and undoes the change.
- Run a program directly, without a shell, where you can. npm on Windows is a batch file and needs one: pass `npm.cmd` unquoted so that it is found on PATH, quote every argument, and pass resolved folder paths with no trailing backslash (other than a drive root). A quoted `"npm.cmd"` looks for npm in the current folder, and a trailing backslash escapes the closing quote.

## The `orca-wrapped` command
- The install command in the README names one commit. After a change to the program or `package.json`, move it in the same pull request to the last commit that changed them, and merge with a merge commit so that the named commit stays in `main`. A commit cannot name itself, so the move is a commit of its own. Check: `tests/directory.test.mjs` (that it names a commit, not that it is the newest).

## Pull requests
- Commit subjects and pull request titles start with a plain prefix, such as `feat:` or `fix:`, with no scope in brackets. Check for commits: `tests/repository.test.mjs`. Titles are checked by eye.
- Check that a pull request is still open before pushing to its branch. A fix pushed after a merge never reaches `main`.
