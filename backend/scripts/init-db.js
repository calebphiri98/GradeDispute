const fs = require('fs');
const path = require('path');
const db = require('../db');
async function main() {
  await db.rawQuery(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  console.log('PostgreSQL schema ready');
  await db.close();
}
main().catch(async err => { console.error(err); await db.close(); process.exitCode = 1; });
