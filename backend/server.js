const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();


const authRoutes = require('./routes/auth');
const appealRoutes = require('./routes/appeals');
const adminRoutes = require('./routes/admin');
const notificationRoutes = require('./routes/notifications');

const app = express();


app.use(cors({ origin: (origin, cb) => { const allowed = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map(s => s.trim()); cb(null, !origin || allowed.includes(origin)); } })); 
app.use(express.json());





app.get('/health', (req, res) => res.json({ ok: true }));

app.get('/', (req, res) => {
  res.send('MUBAS Grade Dispute System API is running!');
});


app.use('/api/auth', authRoutes);
app.use('/api/appeals', appealRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);


const PORT = process.env.PORT || 5000;
if (require.main === module) app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));


module.exports = app; 
