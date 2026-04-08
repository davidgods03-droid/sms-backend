const db = require('../config/db');

// ── GET /api/admin/stats ──────────────────────────────────────────────────────
async function getStats(req, res) {
  try {
    const [[users]]        = await db.query('SELECT COUNT(*) AS total FROM users WHERE role = "user"');
    const [[txAll]]        = await db.query('SELECT COUNT(*) AS total, COALESCE(SUM(amount),0) AS volume FROM transactions WHERE status = "success"');
    const [[txToday]]      = await db.query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(amount),0) AS volume
       FROM transactions
       WHERE status = "success" AND DATE(created_at) = CURDATE()`
    );
    const [[totalBalance]] = await db.query('SELECT COALESCE(SUM(balance),0) AS total FROM users');

    return res.json({
      totalUsers:        users.total,
      totalTransactions: txAll.total,
      totalVolume:       parseFloat(txAll.volume),
      todayTransactions: txToday.total,
      todayVolume:       parseFloat(txToday.volume),
      totalWalletBalance: parseFloat(totalBalance.total),
    });
  } catch (err) {
    console.error('getStats error:', err);
    return res.status(500).json({ message: 'Failed to fetch stats' });
  }
}

// ── GET /api/admin/users ──────────────────────────────────────────────────────
async function getUsers(req, res) {
  try {
    const limit  = Math.min(parseInt(req.query.limit)  || 20, 100);
    const offset = Math.max(parseInt(req.query.offset) || 0,  0);
    const search = req.query.search || '';

    let sql    = `SELECT u.id, u.email, u.username, u.role, u.balance,
                         u.status, u.kyc_verified, u.created_at,
                         va.account_number, va.bank_name
                  FROM users u
                  LEFT JOIN virtual_accounts va ON va.user_id = u.id`;
    const args = [];

    if (search) {
      sql += ' WHERE u.email LIKE ? OR u.username LIKE ?';
      args.push(`%${search}%`, `%${search}%`);
    }
    sql += ' ORDER BY u.created_at DESC LIMIT ? OFFSET ?';
    args.push(limit, offset);

    const [rows] = await db.query(sql, args);
    return res.json(rows.map(r => ({ ...r, balance: parseFloat(r.balance) })));
  } catch (err) {
    console.error('getUsers error:', err);
    return res.status(500).json({ message: 'Failed to fetch users' });
  }
}

// ── PATCH /api/admin/users/:id/status ────────────────────────────────────────
async function updateUserStatus(req, res) {
  const { id }     = req.params;
  const { status } = req.body;

  if (!['active', 'suspended', 'banned'].includes(status)) {
    return res.status(400).json({ message: 'Invalid status value' });
  }
  if (parseInt(id) === req.user.id) {
    return res.status(400).json({ message: 'Cannot change your own status' });
  }

  try {
    await db.query('UPDATE users SET status = ? WHERE id = ? AND role != "admin"', [status, id]);
    return res.json({ message: `User status updated to ${status}` });
  } catch (err) {
    console.error('updateUserStatus error:', err);
    return res.status(500).json({ message: 'Failed to update status' });
  }
}

// ── GET /api/admin/transactions ───────────────────────────────────────────────
async function getAllTransactions(req, res) {
  try {
    const limit  = Math.min(parseInt(req.query.limit)  || 30, 100);
    const offset = Math.max(parseInt(req.query.offset) || 0,  0);

    const [rows] = await db.query(
      `SELECT t.id, t.type, t.amount, t.balance_after, t.reference,
              t.description, t.status, t.created_at,
              u.email, u.username
       FROM transactions t
       JOIN users u ON u.id = t.user_id
       ORDER BY t.created_at DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    return res.json(rows.map(r => ({ ...r, amount: parseFloat(r.amount) })));
  } catch (err) {
    console.error('getAllTransactions error:', err);
    return res.status(500).json({ message: 'Failed to fetch transactions' });
  }
}

module.exports = { getStats, getUsers, updateUserStatus, getAllTransactions };
