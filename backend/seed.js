const bcrypt = require('bcryptjs');
const db = require('./db');

async function main() {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD');
  const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
  await db.query("INSERT INTO users (name, id_number, email, password, role, status) VALUES (?, ?, ?, ?, 'admin', 'active') ON CONFLICT (email) DO NOTHING", ['System Admin', 'ADMIN-001', process.env.ADMIN_EMAIL, hash]);
  await db.close();
}

main().catch(async err => { console.error(err); await db.close(); process.exitCode = 1; });
