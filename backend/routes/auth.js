const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const router = express.Router();


router.post('/register', async (req, res) => {
    try {
        const { name, idNumber, email, password, role, department } = req.body;
        
        const [existing] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
        if (existing.length > 0) return res.status(400).json({ message: 'Email already exists' });

        if (!['student','accounts','hod','lecturer','dean','vc','ict'].includes(role)) return res.status(400).json({ message: 'Invalid account role' });
        const hashedPassword = await bcrypt.hash(password, 10);
        const status = role === 'student' ? 'active' : 'pending';

        await db.query(
            'INSERT INTO users (name, id_number, email, password, role, status, department) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [name, idNumber, email, hashedPassword, role, status, department || null]
        );

        const msg = role === 'student' 
            ? 'Registration successful! You can now log in.' 
            : 'Registration successful. Please wait for Admin approval to activate your account.';

        res.status(201).json({ message: msg });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});


router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
        
        if (users.length === 0) return res.status(404).json({ message: 'User not found' });
        
        const user = users[0];
        if (user.status !== 'active') return res.status(403).json({ message: 'Account pending Admin approval' });

        const validPass = await bcrypt.compare(password, user.password);
        if (!validPass) return res.status(400).json({ message: 'Invalid password' });

        const token = jwt.sign(
            { id: user.id, role: user.role, name: user.name }, 
            process.env.JWT_SECRET, 
            { expiresIn: '1d' }
        );

        res.json({ token, user: { id: user.id, name: user.name, role: user.role } });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;