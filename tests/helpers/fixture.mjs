// Builds a throwaway Orca data folder from plain objects. All data is made up.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Keys are paths inside the folder. A string is written as is. A `.db` value is
 * `{ table: rows }` or `{ table: { columns, rows } }`. Anything else becomes JSON.
 */
export function makeOrcaDir(spec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-fixture-'));
  for (const [name, value] of Object.entries(spec)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (typeof value === 'string') fs.writeFileSync(file, value);
    else if (name.endsWith('.db')) writeDb(file, value);
    else fs.writeFileSync(file, JSON.stringify(value));
  }
  return root;
}

function writeDb(file, tables) {
  const db = new DatabaseSync(file);
  for (const [table, def] of Object.entries(tables)) {
    const rows = Array.isArray(def) ? def : def.rows ?? [];
    const columns = Array.isArray(def) ? [...new Set(rows.flatMap(Object.keys))] : def.columns;
    db.exec(`CREATE TABLE "${table}" (${columns.map((c) => `"${c}"`).join(', ')})`);
    const insert = db.prepare(`INSERT INTO "${table}" VALUES (${columns.map(() => '?').join(', ')})`);
    for (const row of rows) insert.run(...columns.map((c) => row[c] ?? null));
  }
  db.close();
}
