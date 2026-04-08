const { v4: uuidv4 } = require('uuid');
const db             = require('../config/db');

// ── POST /api/transfer ────────────────────────────────────────────────────────
async function transfer(req, res) {
  const { recipientEmail, amount, description } = req.body;
  const senderId = req.user.id;

  // ── Validation ──────────────────────────────────────────
  if (!recipientEmail || !amount) {
    return res.status(400).json({ message: 'recipientEmail and amount are required' });
  }

  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ message: 'Amount must be a positive number' });
  }
  if (parsedAmount < 10) {
    return res.status(400).json({ message: 'Minimum transfer amount is ₦10' });
  }
  if (recipientEmail.toLowerCase() === req.user.email.toLowerCase()) {
    return res.status(400).json({ message: 'Cannot transfer to yourself' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Lock sender row for update
    const [senderRows] = await conn.query(
      'SELECT id, balance FROM users WHERE id = ? FOR UPDATE',
      [senderId]
    );
    const sender = senderRows[0];

    if (parseFloat(sender.balance) < parsedAmount) {
      await conn.rollback();
      return res.status(400).json({ message: 'Insufficient balance' });
    }

    // Find recipient
    const [recipientRows] = await conn.query(
      'SELECT id, balance FROM users WHERE email = ? AND status = "active" FOR UPDATE',
      [recipientEmail.toLowerCase()]
    );
    if (!recipientRows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Recipient not found or account inactive' });
    }
    const recipient = recipientRows[0];

    const reference = `TRF-${uuidv4()}`;
    const desc      = description?.trim() || `Transfer to ${recipientEmail}`;

    // Deduct from sender
    const senderNewBalance = parseFloat(sender.balance) - parsedAmount;
    await conn.query(
      'UPDATE users SET balance = ? WHERE id = ?',
      [senderNewBalance, senderId]
    );
    await conn.query(
      `INSERT INTO transactions
         (user_id, type, amount, balance_after, reference, description, status)
       VALUES (?, 'transfer_out', ?, ?, ?, ?, 'success')`,
      [senderId, parsedAmount, senderNewBalance, reference, desc]
    );

    // Credit recipient
    const recipientNewBalance = parseFloat(recipient.balance) + parsedAmount;
    await conn.query(
      'UPDATE users SET balance = ? WHERE id = ?',
      [recipientNewBalance, recipient.id]
    );
    await conn.query(
      `INSERT INTO transactions
         (user_id, type, amount, balance_after, reference, description, status)
       VALUES (?, 'transfer_in', ?, ?, ?, ?, 'success')`,
      [recipient.id, parsedAmount, recipientNewBalance, reference, `Transfer from ${req.user.email}`]
    );

    await conn.commit();

    return res.json({
      message:    'Transfer successful',
      reference,
      amount:     parsedAmount,
      newBalance: senderNewBalance,
    });

  } catch (err) {
    await conn.rollback();
    console.error('Transfer error:', err);
    return res.status(500).json({ message: 'Transfer failed' });
  } finally {
    conn.release();
  }
}

module.exports = { transfer };
