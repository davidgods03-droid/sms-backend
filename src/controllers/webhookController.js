const { v4: uuidv4 }   = require('uuid');
const db               = require('../config/db');
const monnify          = require('../config/monnify');

/**
 * POST /api/webhook/monnify
 *
 * Monnify calls this URL when a payment is completed.
 * We verify the signature, verify the transaction with Monnify's API,
 * then credit the user's wallet.
 *
 * IMPORTANT: Express must parse this route with express.json() BEFORE
 * any raw-body middleware. The router applies json() specifically for this
 * route in routes/webhook.js.
 */
async function monnifyWebhook(req, res) {
  // ── 1. Validate signature ───────────────────────────────
  const signature = req.headers['monnify-signature'] || '';
  if (!monnify.validateWebhookSignature(signature, req.body)) {
    console.warn('⚠️  Monnify webhook: invalid signature');
    return res.status(401).json({ message: 'Invalid signature' });
  }

  const payload = req.body;

  // Only process successful collection events
  if (payload.eventType !== 'SUCCESSFUL_TRANSACTION') {
    return res.status(200).json({ message: 'Event ignored' });
  }

  const {
    transactionReference,
    paymentReference,
    amountPaid,
    destinationAccountInformation,
  } = payload.eventData || {};

  if (!transactionReference || !amountPaid) {
    return res.status(400).json({ message: 'Missing required fields in payload' });
  }

  // ── 2. Idempotency check ────────────────────────────────
  const [existing] = await db.query(
    'SELECT id FROM transactions WHERE reference = ?',
    [transactionReference]
  );
  if (existing.length) {
    // Already processed – return 200 so Monnify stops retrying
    return res.status(200).json({ message: 'Already processed' });
  }

  // ── 3. Verify with Monnify API ──────────────────────────
  let verified;
  try {
    verified = await monnify.verifyTransaction(transactionReference);
  } catch (err) {
    console.error('Monnify verify error:', err.message);
    return res.status(500).json({ message: 'Verification failed' });
  }

  if (verified.paymentStatus !== 'PAID') {
    return res.status(200).json({ message: 'Payment not confirmed' });
  }

  // ── 4. Match account number to user ────────────────────
  const accountNumber = destinationAccountInformation?.accountNumber;
  if (!accountNumber) {
    return res.status(400).json({ message: 'No destination account in payload' });
  }

  const [vaRows] = await db.query(
    'SELECT user_id FROM virtual_accounts WHERE account_number = ?',
    [accountNumber]
  );
  if (!vaRows.length) {
    console.warn('⚠️  Monnify webhook: unknown account number', accountNumber);
    return res.status(200).json({ message: 'Account not found – ignored' });
  }
  const userId = vaRows[0].user_id;

  // ── 5. Credit wallet (atomic) ───────────────────────────
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [userRows] = await conn.query(
      'SELECT balance FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    const currentBalance = parseFloat(userRows[0].balance);
    const creditAmount   = parseFloat(amountPaid);
    const newBalance     = currentBalance + creditAmount;

    await conn.query(
      'UPDATE users SET balance = ? WHERE id = ?',
      [newBalance, userId]
    );

    await conn.query(
      `INSERT INTO transactions
         (user_id, type, amount, balance_after, reference, description, status, meta)
       VALUES (?, 'credit', ?, ?, ?, ?, 'success', ?)`,
      [
        userId,
        creditAmount,
        newBalance,
        transactionReference,
        `Wallet funded via Monnify (ref: ${paymentReference || transactionReference})`,
        JSON.stringify({ paymentReference, raw: payload.eventData }),
      ]
    );

    await conn.commit();
    console.log(`✅  Wallet credited: user ${userId} +₦${creditAmount}`);
    return res.status(200).json({ message: 'Wallet credited successfully' });

  } catch (err) {
    await conn.rollback();
    console.error('Webhook DB error:', err);
    return res.status(500).json({ message: 'Database error' });
  } finally {
    conn.release();
  }
}

module.exports = { monnifyWebhook };
