# Orca Wrapped

A Wrapped style recap of how you used [Orca](https://orca.dev): a story you tap through in your browser, built on your computer from your own data. Unofficial: it is not made or endorsed by the Orca team.

![Five screens from the story, made from invented demo data](screenshot.jpeg)

## What you get

A story with music and a guess the number quiz:

- how many agents you spawned and how long they worked
- your biggest pod: the most assignments open at once
- your top agents, models and projects, and where your tokens went
- your longest task, busiest day, how assignments ended and how late you work
- your Orca type, and a share card where you pick up to three numbers
- a button to keep the whole story as one HTML file

Ask for a year, such as your "orca wrapped 2026", to get the story of that year alone. Numbers Orca keeps only as all time totals are left out of it unless they all belong to that year.

## Set up

This plugin holds instructions only. The story is built by the `orca-wrapped` command, which you install yourself from the project's repository. The plugin directory does not review that program.

1. Add this plugin.
2. [Install the command](https://github.com/JonathanZheng/orca-wrapped#install-the-command). It needs [Node](https://nodejs.org) 22.13 or later (on Node 23, 23.4 or later).
3. Ask Claude for your "orca wrapped". To see an example first, ask for the demo, which uses invented numbers.

## Privacy

The plugin runs one program on your computer, the `orca-wrapped` command. That command only reads Orca's files. Nothing is uploaded, nothing is collected by the author, and the story page works offline.

It writes `orca.wrapped.html` and `summary.json` to `orca-wrapped-report` in your home folder and opens the story in your browser. Both files can hold the folder names of your projects, so look before you send either one to someone. The share card never shows project names. A story for one year has the year in both names. The demo writes `demo.wrapped.html` and `demo-summary.json`, so it never replaces your own story. The files stay on your computer until you delete them.

The story is built on your computer, but Claude sees what the command prints: the path of the story, the names of any data it could not read and, for one year, what was left out. The path includes the folder the story was written to, so it usually holds your account name, and any name in a folder you pick with `--out`. That output goes to Claude's provider like anything else Claude reads. The command does not print your numbers or project labels from Orca.

## Credits and licence

The idea and the story format follow [claude-wrapped](https://github.com/nateherkai/claude-wrapped) by Nate Herk. The code is under the MIT licence.
