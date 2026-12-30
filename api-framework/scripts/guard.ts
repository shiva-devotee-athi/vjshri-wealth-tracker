// Import first in any script that must never touch a real database.
const host = new URL(process.env.DATABASE_URL ?? 'postgres://invalid').hostname;
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(host)) {
  console.error('Refusing to run: development scripts need a local database and NODE_ENV other than production.');
  process.exit(1);
}
