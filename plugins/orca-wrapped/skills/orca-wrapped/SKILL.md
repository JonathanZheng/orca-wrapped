---
name: orca-wrapped
description: Use when someone says "orca wrapped", "/orca-wrapped", "orca recap", "my Orca Wrapped", or asks for a Spotify Wrapped style recap of how they used Orca (the app that runs coding agents side by side). Runs the orca-wrapped command the person has installed, which reads the Orca data on this computer and builds an offline story page. Nothing is uploaded.
---

# Orca Wrapped

Builds a story page from the Orca data on this computer and opens it in the browser. This plugin holds instructions only. The work is done by the `orca-wrapped` command, which the person installs themselves.

## Run it

```bash
orca-wrapped
```

It prints the path of the story and opens it. The story is built on this computer and the command uploads nothing, but what it prints is read by you, so it reaches your model provider.

If there is no such command, stop. Tell the person it is not installed yet and give them this link:
https://github.com/JonathanZheng/orca-wrapped#install-the-command

Do not install or download it for them, and do not look for another way to build the story.

| Option | Use it when |
| --- | --- |
| `--year <YYYY>` | The person asks for one year from 2020 to now, such as "orca wrapped 2026" or `/orca-wrapped 2025`. Not with `--demo`. |
| `--demo` | The person wants to see an example. All its numbers are made up. |
| `--orca-dir <folder>` | It found no data and the person knows where Orca keeps it. |
| `--out <folder>` | The person wants the files somewhere other than `~/orca-wrapped-report`. |
| `--no-open` | There is no browser here, such as over SSH. |

Lines starting `skipped` name data it could not read. Pass them on. So should a line starting `left out`: it names what Orca does not date, which a one year story cannot include.

If `--year` gets back a usage line that does not list `--year`, the installed command is older than that option. Give them the same link to update it.

## Then

Go by the exit code.

| Exit code | What to tell the person |
| --- | --- |
| 0 | The path, and one line inviting them to open it |
| 1 | It failed, with the line it printed |
| 2 | It found no Orca data it could use. No story was written |

Do not say any of their numbers: the story reveals them one at a time, and the first is a guessing game. Do not promise a particular slide either: which ones appear depends on their data.

## Do not read the data yourself

Do not open Orca's data folder, `summary.json` or the story page, or their one year versions. They hold private details, such as project names, and reading them would send those details to your model provider. The command's output is all you need.
