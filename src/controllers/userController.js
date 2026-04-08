const db = require('../config/db');

// ── GET /api/user/profile ─────────────────────────────────────────────────────
async function getProfile(req, res) {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.email, u.username, u.role, u.balance, u.status,
              u.kyc_verified, u.created_at,
              va.account_number, va.account_name, va.bank_name
       FROM users u
       LEFT JOIN virtual_accounts va ON va.user_id = u.id
       WHERE u.id = ?`,
      [req.user.id]
    );

    if (!rows.length) return res.status(404).json({ message: 'User not found' });

    const row = rows[0];
    const profile = {
      id:          row.id,
      email:       row.email,
      username:    row.username,
      role:        row.role,
      balance:     parseFloat(row.balance),
      status:      row.status,
      kycVerified: !!row.kyc_verified,
      createdAt:   row.created_at,
      virtualAccount: row.account_number ? {
        accountNumber: row.account_number,
        accountName:   row.account_name,
        bankName:      row.bank_name,
      } : null,
    };

    return res.json(profile);
  } catch (err) {
    console.error('getProfile error:', err);
    return res.status(500).json({ message: 'Failed to fetch profile' });
  }
}

// ── GET /api/user/wallet ──────────────────────────────────────────────────────
async function getWallet(req, res) {
  try {
    const [rows] = await db.query(
      'SELECT balance FROM users WHERE id = ?',
      [req.user.id]
    );
    return res.json({ balance: parseFloat(rows[0].balance) });
  } catch (err) {
    console.error('getWallet error:', err);
    return res.status(500).json({ message: 'Failed to fetch wallet' });
  }
}

// ── GET /api/user/transactions ────────────────────────────────────────────────
async function getTransactions(req, res) {
  try {
    const limit  = Math.min(parseInt(req.query.limit)  || 20, 100);
    const offset = Math.max(parseInt(req.query.offset) || 0,  0);

    const [rows] = await db.query(
      `SELECT id, type, amount, balance_after, reference, description, status, created_at
       FROM transactions
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, limit, offset]
    );

    return res.json(rows.map(r => ({ ...r, amount: parseFloat(r.amount) })));
  } catch (err) {
    console.error('getTransactions error:', err);
    return res.status(500).json({ message: 'Failed to fetch transactions' });
  }
}

module.exports = { getProfile, getWallet, getTransactions };
