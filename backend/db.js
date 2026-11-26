const { Pool } = require('pg');
require('dotenv').config();

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });

const translate = (sql) => {
  let index = 0;
  const query = sql.replace(/\?/g, () => `$${++index}`)
    .replace(/CURDATE\(\)/gi, 'CURRENT_DATE')
    .replace(/\bAS\s+studentName\b/gi, 'AS "studentName"')
    .replace(/\bAS\s+start_date\b/gi, 'AS start_date')
    .replace(/\bAS\s+end_date\b/gi, 'AS end_date')
    .replace(/\bstatus\s*=\s*"(pending|active|rejected)"/gi, "status = '$1'");
  return /^\s*INSERT\s+INTO\s+(users|appeals|appeal_history|notifications)\b/i.test(query) && !/\bRETURNING\b/i.test(query) ? `${query} RETURNING id` : query;
};

const wrap = (client, own) => ({
  query: async (sql, params = []) => {
    const result = await client.query(translate(sql), params);
    const isSelect = /^\s*(SELECT|WITH)\b/i.test(sql);
    return [isSelect ? result.rows : { insertId: result.rows[0]?.id, affectedRows: result.rowCount }, result.fields];
  },
  beginTransaction: async () => client.query('BEGIN'),
  commit: async () => client.query('COMMIT'),
  rollback: async () => client.query('ROLLBACK'),
  release: () => { if (own) client.release(); }
});

module.exports = {
  query: (sql, params) => wrap(pool, false).query(sql, params),
  getConnection: async () => wrap(await pool.connect(), true),
  rawQuery: (sql, params) => pool.query(sql, params),
  close: () => pool.end()
};
