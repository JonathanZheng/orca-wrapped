// Preloaded into the command: someone else's file already has the first temporary name it will try.
import fs from 'node:fs';
import path from 'node:path';

fs.writeFileSync(path.join(process.env.TAKEN_IN, `demo.wrapped.html.${process.pid}.tmp`), 'mine');
