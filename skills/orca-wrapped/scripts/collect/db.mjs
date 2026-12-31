import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function openReadOnly(file) {
  return fs.existsSync(file) ? new DatabaseSync(file, { readOnly: true }) : null;
}
