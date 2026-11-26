const jwt = require('jsonwebtoken');

exports.verifyToken = (req, res, next) => {
  const authorization = req.header('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return res.status(401).json({ message: 'Access Denied' });
  try {
    req.user = jwt.verify(authorization.slice(7), process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid Token' });
  }
};

exports.checkRole = roles => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ message: 'Access Denied: Unauthorized Role' });
  next();
};
