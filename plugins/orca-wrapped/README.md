# Orca Wrapped

A Wrapped style recap of how you used [Orca](https://orca.dev), built from data on your own computer. Unofficial: it is not made or endorsed by the Orca team.

## Before you start

This plugin holds instructions only. It runs the `orca-wrapped` command, which you install yourself from the project's repository. The plugin directory does not review that program.

Follow [Install the command](https://github.com/JonathanZheng/orca-wrapped#install-the-command). It needs [Node](https://nodejs.org) 22.13 or later (on Node 23, 23.4 or later).

## Use it

Ask Claude for your "orca wrapped". To see an example first, ask for the demo, which uses invented numbers.

## What you get

A story you tap through in your browser, with music and a guess the number quiz:

- how many agents you spawned and how long they worked
- your biggest pod: the most assignments open at once
- your top agents, models and projects, and where your tokens went
- your longest task, busiest day, how assignments ended and how late you work
- your Orca type, and a share card where you pick up to three numbers

## Privacy

The plugin runs one program on your computer, the `orca-wrapped` command. That command only reads Orca's files. Nothing is uploaded, nothing is collected by the author, and the story page works offline.

It writes `orca.wrapped.html` and `summary.json` to `orca-wrapped-report` in your home folder and opens the story in your browser. Both files can hold the folder names of your projects, so look before you send either one to someone. The share card never shows project names. The files stay on your computer until you delete them.

Claude sees what the command prints: the path of the story, which usually includes your account name, and the names of any data it could not read. That output goes to Claude's provider like anything else Claude reads. Your numbers and project names are not in it.

## Credits and licence

The idea and the story format follow [claude-wrapped](https://github.com/nateherkai/claude-wrapped) by Nate Herk. The code is under the MIT licence.
