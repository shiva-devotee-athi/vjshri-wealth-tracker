// Generates a Drizzle migration and names it NN-name.sql (01-auth-init.sql, 02-ledger.sql, ...).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const name = process.argv[2];
if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
  console.error('Usage: pnpm db:generate <kebab-case-name>');
  process.exit(1);
}

const journalPath = 'drizzle/meta/_journal.json';
type Journal = { entries: { idx: number; tag: string }[] };
const read = (): Journal => (existsSync(journalPath) ? JSON.parse(readFileSync(journalPath, 'utf8')) : { entries: [] });

const before = read().entries.length;
execFileSync('drizzle-kit', ['generate', '--name', name], { stdio: 'inherit' });

const journal = read();
for (const entry of journal.entries.slice(before)) {
  const tag = `${String(entry.idx + 1).padStart(2, '0')}-${name}`;
  renameSync(`drizzle/${entry.tag}.sql`, `drizzle/${tag}.sql`);
  entry.tag = tag;
}
if (journal.entries.length > before) writeFileSync(journalPath, JSON.stringify(journal, null, 2));
