const express = require('express');
const db = require('../db');
const { verifyToken, checkRole } = require('../middleware/auth');
const router = express.Router();

router.get('/pending-users', verifyToken, checkRole(['admin']), async (req, res) => {
    try {
        const [users] = await db.query('SELECT id, name, id_number, email, role, department FROM users WHERE status = "pending"');
        res.json(users);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/approve-user/:id', verifyToken, checkRole(['admin']), async (req, res) => {
    try {
        const { role } = req.body;
        if (!['student','accounts','hod','lecturer','dean','vc','ict'].includes(role)) return res.status(400).json({ message: 'Invalid account role' });
        await db.query('UPDATE users SET status = "active", role = ? WHERE id = ?', [role, req.params.id]);
        res.json({ message: 'User account activated' });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get('/appeal-window', verifyToken, checkRole(['admin']), async (req, res) => {
    try {
        const [rows] = await db.query('SELECT appeal_start_date as start_date, appeal_end_date as end_date FROM settings WHERE id = 1');
        res.json(rows[0] || {});
    } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/appeal-window', verifyToken, checkRole(['admin']), async (req, res) => {
    try {
        const { startDate, endDate } = req.body;
        await db.query('UPDATE settings SET appeal_start_date = ?, appeal_end_date = ? WHERE id = 1', [startDate, endDate]);
        res.json({ message: 'Appeal window updated' });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get('/reports', verifyToken, checkRole(['admin']), async (req, res) => {
    try {
        const [appeals] = await db.query(`
            SELECT a.*, u.name as studentName 
            FROM appeals a 
            JOIN users u ON a.student_id = u.id 
            ORDER BY a.created_at DESC
        `);
        res.json({ allAppeals: appeals });
    } catch (err) { res.status(500).json({ message: err.message }); }
});


router.put('/appeals/:id/further-appeal', verifyToken, checkRole(['admin']), async (req, res) => {
    try {
        const { outcome, comment } = req.body;
        const appealId = req.params.id;

        
        await db.query('UPDATE appeals SET further_appeal_outcome = ? WHERE id = ?', [outcome, appealId]);

        
        await db.query(
            'INSERT INTO appeal_history (appeal_id, actor_id, action, comment) VALUES (?, ?, ?, ?)',
            [appealId, req.user.id, `COMMITTEE_${outcome.toUpperCase()}`, comment]
        );

        
        const [appeal] = await db.query('SELECT student_id, module_name FROM appeals WHERE id = ?', [appealId]);
        if (appeal.length > 0) {
            const outcomeText = outcome === 'approved' ? 'Decision Overturned' : 'Original Decision Upheld';
            await db.query(
                'INSERT INTO notifications (user_id, appeal_id, message) VALUES (?, ?, ?)',
                [appeal[0].student_id, appealId, `The University Appeals Committee has reviewed your appeal for ${appeal[0].module_name}. Outcome: ${outcomeText}.`]
            );
        }

        res.json({ message: 'Further appeal outcome recorded successfully' });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;