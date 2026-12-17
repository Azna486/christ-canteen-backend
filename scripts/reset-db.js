// npm run db:reset
// Wipes the DEVELOPMENT database and rebuilds it from every file in
// db/migrations, in order (001, 002, …). All test data comes back fresh.
// Refuses to run in production.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

(async () => {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to reset the database in production.');
    process.exit(1);
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  try {
    await client.connect();
  } catch (e) {
    console.error(`Cannot connect to the database (${e.message}). Is PostgreSQL running, and is DATABASE_URL in .env right?`);
    process.exit(1);
  }
  const dir = path.join(__dirname, '..', 'db', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  try {
    console.log('Wiping database…');
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    for (const f of files) {
      process.stdout.write(`  ${f} … `);
      await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      console.log('ok');
    }
    console.log(`Done: ${files.length} migrations applied.`);
  } catch (e) {
    console.error('\nFailed:', e.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
})();
