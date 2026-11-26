const db = require('../db');
async function main() {
  const result = await db.rawQuery('SELECT CURRENT_DATABASE() AS database, (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM appeals) AS appeals');
  console.log(result.rows[0]);
  await db.close();
}
main().catch(async err => { console.error(err); await db.close(); process.exitCode = 1; });
