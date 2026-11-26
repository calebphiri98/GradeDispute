const fs = require('fs');
const path = require('path');
const db = require('../db');

const columns = {
  users: ['id','name','id_number','email','password','role','status','created_at','department'],
  settings: ['id','appeal_start_date','appeal_end_date'],
  appeals: ['id','student_id','department','module_name','reason','proof_of_payment','current_stage','created_at','completed_at','further_appeal_outcome'],
  appeal_history: ['id','appeal_id','actor_id','action','comment','created_at'],
  notifications: ['id','user_id','appeal_id','message','is_read','created_at']
};

async function main() {
  await db.rawQuery(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  const data = require('./migration-data.json');
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    for (const table of Object.keys(columns)) {
      const names = columns[table];
      for (const original of data[table]) {
        const values = original.map((v, i) => table === 'notifications' && names[i] === 'is_read' ? Boolean(v) : v);
        const placeholders = values.map((_, i) => `$${i + 1}`).join(',');
        await dbRaw(conn, `INSERT INTO ${table} (${names.join(',')}) VALUES (${placeholders}) ON CONFLICT (id) DO NOTHING`, values);
      }
      if (table !== 'settings') await dbRaw(conn, `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), EXISTS(SELECT 1 FROM ${table}))`);
    }
    const uploads = path.join(__dirname, '..', 'uploads');
    for (const appeal of data.appeals) {
      const fileName = appeal[5];
      const filePath = path.join(uploads, path.basename(fileName));
      if (!fs.existsSync(filePath)) continue;
      const ext = path.extname(fileName).toLowerCase();
      const mime = ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : 'image/jpeg';
      await dbRaw(conn, 'INSERT INTO appeal_files (appeal_id,filename,mime_type,content) VALUES ($1,$2,$3,$4) ON CONFLICT (appeal_id) DO NOTHING', [appeal[0],fileName,mime,fs.readFileSync(filePath)]);
    }
    await conn.commit();
    console.log('Legacy data and matching receipts migrated');
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
    await db.close();
  }
}

async function dbRaw(conn, sql, values = []) {
  const params = values;
  const translate = sql.replace(/\$([0-9]+)/g, '?');
  return conn.query(translate, params);
}
main().catch(err => { console.error(err); process.exitCode = 1; });
