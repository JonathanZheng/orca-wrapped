// Preloaded into the command: notes which program it would have started, and starts nothing.
import cp from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

cp.spawn = (command, args) => {
  fs.writeFileSync(process.env.SPAWN_LOG, JSON.stringify([command, ...args]));
  return { on() {}, unref() {} };
};
syncBuiltinESMExports();
