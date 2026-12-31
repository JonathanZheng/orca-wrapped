---
name: orca-wrapped
description: Use when someone says "orca wrapped", "/orca-wrapped", "orca recap", "my Orca Wrapped", or asks for a Spotify Wrapped style recap of how they used Orca (the app that runs coding agents side by side). Reads the Orca data on this computer and builds an offline story page with a share card. Nothing is uploaded.
---

# Orca Wrapped

Builds a story page from the Orca data on this computer and opens it in the browser.

## Run it

Run this, with `<this skill folder>` replaced by the folder that holds this file:

```bash
node "<this skill folder>/scripts/wrapped.mjs"
```

It prints the path of the story and opens it. It needs Node 22.13 or later.

| Option | Use it when |
| --- | --- |
| `--demo` | The person wants to see an example. All its numbers are made up. |
| `--orca-dir <folder>` | It found no data and the person knows where Orca keeps it. |
| `--out <folder>` | The person wants the files somewhere other than `~/orca-wrapped-report`. |
| `--no-open` | There is no browser here, such as over SSH. |

Exit code 2 means it found no Orca data. Lines starting `skipped` name data it could not read. The story is still built without it, so pass those lines on.

## Then

Give the person the path, and one or two lines to make them want to open it, such as "your Orca type is waiting at the end". Do not say any of their numbers: the story reveals them one at a time, and the first is a guessing game.

## Do not read the data yourself

Do not open Orca's data folder, `summary.json` or the story page. They hold private details, such as project names, and reading them would send those details to your model provider. The command's output is all you need.
