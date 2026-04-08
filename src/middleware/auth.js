const jwt = require('jsonwebtoken');
const db  = require('../config/db');

/**
 * Verifies the JWT in the Authorization header and attaches
 * the full user row to req.user.
 */
async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const token   = header.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const [rows] = await db.query(
      'SELECT id, email, username, role, balance, status FROM users WHERE id = ?',
      [decoded.id]
    );

    if (!rows.length) return res.status(401).json({ message: 'User not found' });
    if (rows[0].status !== 'active') {
      return res.status(403).json({ message: 'Account suspended or banned' });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    return res.status(401).json({ message: 'Invalid token' });
  }
}

/**
 * Must be used AFTER authenticate.
 * Rejects requests from non-admin users.
 */
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  next();
}

module.exports = { authenticate, requireAdmin };
