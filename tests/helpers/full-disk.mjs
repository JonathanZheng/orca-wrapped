// Preloaded into the command: every file write stores a little and then fails, as on a full disk.
import fs from 'node:fs';

const write = fs.writeFileSync;
fs.writeFileSync = (target, data, options) => {
  write(target, String(data).slice(0, 10), options);
  throw Object.assign(new Error('no space left'), { code: 'ENOSPC' });
};
