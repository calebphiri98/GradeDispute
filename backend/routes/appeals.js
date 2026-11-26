const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const { verifyToken, checkRole } = require('../middleware/auth');
const router = express.Router();


const STAFF_ROLES = ['accounts', 'hod', 'lecturer', 'dean', 'vc', 'ict'];
const ROLE_TO_STAGE = { accounts: 'PENDING_PAYMENT', hod: 'WITH_HOD', lecturer: 'WITH_LECTURER', dean: 'WITH_DEAN', vc: 'WITH_VC', ict: 'WITH_ICT' };
const STAGE_TO_ROLE = Object.fromEntries(Object.entries(ROLE_TO_STAGE).map(([role, stage]) => [stage, role]));
const NEXT_STAGE = { accounts: 'WITH_HOD', hod: 'WITH_LECTURER', lecturer: 'WITH_DEAN', dean: 'WITH_VC', vc: 'WITH_ICT', ict: 'COMPLETED' };
const STAGE_NAMES = {
  PENDING_PAYMENT: 'payment verification',
  WITH_HOD: 'the Head of Department',
  WITH_LECTURER: 'remarking by the lecturer',
  WITH_DEAN: 'the Executive Dean',
  WITH_VC: 'the Vice Chancellor',
  WITH_ICT: 'the ICT Department (grade update)',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
};
const PROOF_VIEWERS = ['accounts', 'admin']; 


const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, 
  fileFilter: (req, file, cb) =>
    ALLOWED_TYPES.includes(file.mimetype) ? cb(null, true) : cb(new Error('INVALID_TYPE')),
});
const uploadProof = (req, res, next) => {
  upload.single('proofOfPayment')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'File is too large. Maximum size is 5 MB.' });
    if (err.message === 'INVALID_TYPE') return res.status(400).json({ message: 'Proof of payment must be a PDF, JPG or PNG file.' });
    console.error(err);
    res.status(400).json({ message: 'Could not upload the file.' });
  });
};
const removeUpload = () => {};


const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
};


const withTransaction = async (work) => {
  const conn = typeof db.getConnection === 'function' ? await db.getConnection() : db;
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    if (conn !== db) conn.release();
  }
};






router.post('/', verifyToken, checkRole(['student']), uploadProof, async (req, res) => {
  try {
    const department = (req.body.department || '').trim();
    const moduleName = (req.body.moduleName || '').trim();
    const reason = (req.body.reason || '').trim();
    const proof = req.file ? `${Date.now()}-${require('crypto').randomUUID()}${path.extname(req.file.originalname).toLowerCase()}` : null;

    if (!proof) return res.status(400).json({ message: 'Proof of payment is required' });
    if (!department || !moduleName || !reason) {
      removeUpload(req);
      return res.status(400).json({ message: 'Please fill in the department, module and reason.' });
    }

    
    const [win] = await db.query(
      'SELECT (CURDATE() BETWEEN appeal_start_date AND appeal_end_date) AS is_open FROM settings WHERE id = 1'
    );
    if (!win.length || !win[0].is_open) {
      removeUpload(req);
      return res.status(403).json({ message: 'The appeal window is closed.' });
    }

    await withTransaction(async (conn) => {
      const [result] = await conn.query(
        'INSERT INTO appeals (student_id, department, module_name, reason, proof_of_payment) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, department, moduleName, reason, proof]
      );
      const appealId = result.insertId;

      await conn.query('INSERT INTO appeal_files (appeal_id, filename, mime_type, content) VALUES (?, ?, ?, ?)', [appealId, proof, req.file.mimetype, req.file.buffer]);

      await conn.query(
        'INSERT INTO appeal_history (appeal_id, actor_id, action, comment) VALUES (?, ?, ?, ?)',
        [appealId, req.user.id, 'SUBMITTED', 'Initial appeal submission']
      );

      await conn.query(
        'INSERT INTO notifications (user_id, appeal_id, message) VALUES (?, ?, ?)',
        [req.user.id, appealId, `Your appeal for ${moduleName} (${department}) was submitted successfully.`]
      );

      
      const [accounts] = await conn.query("SELECT id FROM users WHERE role = 'accounts' AND status = 'active'");
      for (const staff of accounts) {
        await conn.query(
          'INSERT INTO notifications (user_id, appeal_id, message) VALUES (?, ?, ?)',
          [staff.id, appealId, `Action Required: A new appeal for ${moduleName} is waiting for payment verification.`]
        );
      }
    });

    res.status(201).json({ message: 'Appeal submitted successfully' });
  } catch (err) {
    removeUpload(req);
    fail(res, err);
  }
});

router.get('/my-appeals', verifyToken, checkRole(['student']), async (req, res) => {
  try {
    const [appeals] = await db.query('SELECT * FROM appeals WHERE student_id = ? ORDER BY created_at DESC', [req.user.id]);
    res.json(appeals);
  } catch (err) { fail(res, err); }
});

router.get('/window', verifyToken, async (req, res) => {
  try {
    const [rows] = await db.query('SELECT appeal_start_date AS start_date, appeal_end_date AS end_date FROM settings WHERE id = 1');
    res.json(rows[0] || {});
  } catch (err) { fail(res, err); }
});


router.get('/:id/history', verifyToken, async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, student_id, current_stage FROM appeals WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Appeal not found.' });
    const appeal = rows[0];
    const role = req.user.role;

    let allowed = false;
    if (role === 'admin') {
      allowed = true;
    } else if (role === 'student') {
      allowed = appeal.student_id === req.user.id;
    } else if (STAFF_ROLES.includes(role)) {
      const [acted] = await db.query(
        'SELECT 1 FROM appeal_history WHERE appeal_id = ? AND actor_id = ? LIMIT 1',
        [appeal.id, req.user.id]
      );
      allowed = ROLE_TO_STAGE[role] === appeal.current_stage || acted.length > 0;
    }
    if (!allowed) return res.status(403).json({ message: 'You are not allowed to view this appeal.' });

    const [history] = await db.query(`
      SELECT h.*, u.role AS actor_role
      FROM appeal_history h
      JOIN users u ON h.actor_id = u.id
      WHERE h.appeal_id = ? ORDER BY h.created_at ASC
    `, [req.params.id]);
    res.json(history);
  } catch (err) { fail(res, err); }
});


router.get('/:id/proof', verifyToken, async (req, res) => {
  try {
    const [rows] = await db.query('SELECT student_id, proof_of_payment FROM appeals WHERE id = ?', [req.params.id]);
    if (rows.length === 0 || !rows[0].proof_of_payment) {
      return res.status(404).json({ message: 'Document not found.' });
    }
    const isOwner = req.user.role === 'student' && rows[0].student_id === req.user.id;
    if (!PROOF_VIEWERS.includes(req.user.role) && !isOwner) {
      return res.status(403).json({ message: 'You are not allowed to view this document.' });
    }
    const file = await db.rawQuery('SELECT mime_type, content FROM appeal_files WHERE appeal_id = $1', [req.params.id]);
    if (file.rows.length) {
      res.setHeader('Content-Type', file.rows[0].mime_type);
      res.setHeader('Content-Disposition', 'inline');
      return res.send(file.rows[0].content);
    }
    const legacyPath = path.join(__dirname, '..', 'uploads', path.basename(rows[0].proof_of_payment));
    if (fs.existsSync(legacyPath)) return res.sendFile(legacyPath);
    return res.status(404).json({ message: 'Document not found.' });
  } catch (err) { fail(res, err); }
});





router.get('/staff-cases', verifyToken, checkRole(STAFF_ROLES), async (req, res) => {
  try {
    const stage = ROLE_TO_STAGE[req.user.role];
    const [appeals] = await db.query(
      'SELECT a.*, u.name AS studentName FROM appeals a JOIN users u ON a.student_id = u.id WHERE a.current_stage = ? ORDER BY a.created_at ASC',
      [stage]
    );
    
    if (!PROOF_VIEWERS.includes(req.user.role)) {
      appeals.forEach((a) => delete a.proof_of_payment);
    }
    res.json(appeals);
  } catch (err) { fail(res, err); }
});


router.put('/:id/process', verifyToken, checkRole(STAFF_ROLES), async (req, res) => {
  try {
    const decision = String(req.body.decision || '').toLowerCase();
    const comment = String(req.body.comment || '').trim();

    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ message: 'The decision must be approve or reject.' });
    }
    if (decision === 'reject' && !comment) {
      return res.status(400).json({ message: 'A comment is required when rejecting an appeal.' });
    }

    const outcome = await withTransaction(async (conn) => {
      
      const [rows] = await conn.query(
        'SELECT student_id, module_name, current_stage FROM appeals WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (rows.length === 0) return { status: 404, message: 'Appeal not found.' };
      const appeal = rows[0];

      
      if (STAGE_TO_ROLE[appeal.current_stage] !== req.user.role) {
        return { status: 403, message: 'This appeal is not at your stage.' };
      }

      const newStage = decision === 'reject' ? 'REJECTED' : NEXT_STAGE[req.user.role];
      const finished = newStage === 'COMPLETED' || newStage === 'REJECTED';

      
      if (finished) {
        await conn.query('UPDATE appeals SET current_stage = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?', [newStage, req.params.id]);
      } else {
        await conn.query('UPDATE appeals SET current_stage = ? WHERE id = ?', [newStage, req.params.id]);
      }

      
      await conn.query(
        'INSERT INTO appeal_history (appeal_id, actor_id, action, comment) VALUES (?, ?, ?, ?)',
        [req.params.id, req.user.id, decision.toUpperCase(), comment || 'No comment']
      );

      
      const studentMsg = newStage === 'REJECTED'
        ? `Your appeal for ${appeal.module_name} was rejected. Comment: ${comment}`
        : newStage === 'COMPLETED'
          ? `Your appeal for ${appeal.module_name} is complete.`
          : `Your appeal for ${appeal.module_name} has moved to: ${STAGE_NAMES[newStage]}.`;
      await conn.query(
        'INSERT INTO notifications (user_id, appeal_id, message) VALUES (?, ?, ?)',
        [appeal.student_id, req.params.id, studentMsg]
      );

      
      if (!finished) {
        const [staffUsers] = await conn.query(
          "SELECT id FROM users WHERE role = ? AND status = 'active'",
          [STAGE_TO_ROLE[newStage]]
        );
        for (const staff of staffUsers) {
          await conn.query(
            'INSERT INTO notifications (user_id, appeal_id, message) VALUES (?, ?, ?)',
            [staff.id, req.params.id, `Action Required: A new appeal for ${appeal.module_name} is waiting for you.`]
          );
        }
      }

      return { status: 200, message: `Appeal moved to ${newStage}` };
    });

    res.status(outcome.status).json({ message: outcome.message });
  } catch (err) { fail(res, err); }
});


router.get('/staff-history', verifyToken, checkRole(STAFF_ROLES), async (req, res) => {
  try {
    const [history] = await db.query(`
      SELECT h.*, a.module_name, a.department, u.name AS studentName, a.current_stage
      FROM appeal_history h
      JOIN appeals a ON h.appeal_id = a.id
      JOIN users u ON a.student_id = u.id
      WHERE h.actor_id = ?
      ORDER BY h.created_at DESC
    `, [req.user.id]);
    res.json(history);
  } catch (err) { fail(res, err); }
});

module.exports = router;