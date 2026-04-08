const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const db       = require('../config/db');
const monnify  = require('../config/monnify');

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// ── POST /api/auth/register ───────────────────────────────────────────────────
async function register(req, res) {
  const { email, username, password } = req.body;

  if (!email || !username || !password) {
    return res.status(400).json({ message: 'email, username and password are required' });
  }
  if (password.length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Check for existing user
    const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) {
      await conn.rollback();
      return res.status(409).json({ message: 'Email already registered' });
    }

    // Hash password
    const hash = await bcrypt.hash(password, 12);

    // Insert user
    const [result] = await conn.query(
      'INSERT INTO users (email, username, password) VALUES (?, ?, ?)',
      [email.toLowerCase().trim(), username.trim(), hash]
    );
    const userId = result.insertId;

    // Create Monnify virtual account
    let virtualAccount = null;
    try {
      virtualAccount = await monnify.createVirtualAccount({ id: userId, email, username });
      await conn.query(
        `INSERT INTO virtual_accounts
           (user_id, account_number, account_name, bank_name, bank_code, contract_code)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          userId,
          virtualAccount.accountNumber,
          virtualAccount.accountName,
          virtualAccount.bankName,
          virtualAccount.bankCode,
          virtualAccount.contractCode,
        ]
      );
    } catch (monnifyErr) {
      // Don't block registration if Monnify is down – log and continue
      console.error('⚠️  Monnify virtual account creation failed:', monnifyErr.message);
    }

    await conn.commit();

    const [rows] = await db.query(
      'SELECT id, email, username, role, balance, status, created_at FROM users WHERE id = ?',
      [userId]
    );

    const token = signToken(rows[0]);
    return res.status(201).json({ token, user: rows[0], virtualAccount });

  } catch (err) {
    await conn.rollback();
    console.error('Register error:', err);
    return res.status(500).json({ message: 'Registration failed' });
  } finally {
    conn.release();
  }
}

// ── POST /api/auth/login ──────────────────────────────────────────────────────
async function login(req, res) {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'email and password are required' });
  }

  try {
    const [rows] = await db.query(
      'SELECT id, email, username, password, role, balance, status FROM users WHERE email = ?',
      [email.toLowerCase().trim()]
    );

    if (!rows.length) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const user = rows[0];

    if (user.status !== 'active') {
      return res.status(403).json({ message: 'Account suspended or banned' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    delete user.password;
    const token = signToken(user);
    return res.json({ token, user });

  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Login failed' });
  }
}

module.exports = { register, login };
