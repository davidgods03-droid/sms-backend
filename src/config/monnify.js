/**
 * Monnify Service
 * Handles authentication, virtual-account creation, and transaction verification.
 */

const axios  = require('axios');
const crypto = require('crypto');

const BASE_URL       = process.env.MONNIFY_BASE_URL       || 'https://api.monnify.com';
const API_KEY        = process.env.MONNIFY_API_KEY;
const SECRET_KEY     = process.env.MONNIFY_SECRET_KEY;
const CONTRACT_CODE  = process.env.MONNIFY_CONTRACT_CODE;
const WEBHOOK_SECRET = process.env.MONNIFY_WEBHOOK_SECRET;

// Cache the bearer token so we don't re-authenticate every request
let cachedToken      = null;
let tokenExpiresAt   = 0;

// ── Authentication ────────────────────────────────────────────────────────────

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken;

  const credentials = Buffer.from(`${API_KEY}:${SECRET_KEY}`).toString('base64');

  const { data } = await axios.post(
    `${BASE_URL}/api/v1/auth/login`,
    {},
    { headers: { Authorization: `Basic ${credentials}` } }
  );

  if (!data.requestSuccessful) {
    throw new Error('Monnify authentication failed: ' + JSON.stringify(data));
  }

  cachedToken    = data.responseBody.accessToken;
  tokenExpiresAt = Date.now() + data.responseBody.expiresIn * 1000;
  return cachedToken;
}

async function authHeaders() {
  const token = await getAccessToken();
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

// ── Virtual Account ───────────────────────────────────────────────────────────

/**
 * Creates a reserved virtual account for a user.
 * @param {object} user  - { id, email, username }
 * @returns {object}     - { accountNumber, accountName, bankName, bankCode, contractCode }
 */
async function createVirtualAccount(user) {
  const headers = await authHeaders();

  const payload = {
    accountReference:  `user_${user.id}_${Date.now()}`,
    accountName:        user.username,
    currencyCode:      'NGN',
    contractCode:       CONTRACT_CODE,
    customerEmail:      user.email,
    customerName:       user.username,
    getAllAvailableBanks: false,
    preferredBanks:    ['035'],  // Wema Bank (ALAT) – change as needed
  };

  const { data } = await axios.post(
    `${BASE_URL}/api/v2/bank-transfer/reserved-accounts`,
    payload,
    { headers }
  );

  if (!data.requestSuccessful) {
    throw new Error('Failed to create virtual account: ' + JSON.stringify(data.responseMessage));
  }

  const body    = data.responseBody;
  const account = body.accounts?.[0] || {};

  return {
    accountNumber: account.accountNumber || body.accountNumber,
    accountName:   body.accountName,
    bankName:      account.bankName      || body.bankName,
    bankCode:      account.bankCode      || '',
    contractCode:  body.contractCode,
  };
}

// ── Transaction Verification ──────────────────────────────────────────────────

/**
 * Verifies a completed Monnify transaction by its reference.
 * @param {string} transactionReference
 * @returns {object} Monnify transaction body
 */
async function verifyTransaction(transactionReference) {
  const headers = await authHeaders();
  const ref     = encodeURIComponent(transactionReference);

  const { data } = await axios.get(
    `${BASE_URL}/api/v2/merchant/transactions/query?transactionReference=${ref}`,
    { headers }
  );

  if (!data.requestSuccessful) {
    throw new Error('Transaction verification failed: ' + JSON.stringify(data.responseMessage));
  }

  return data.responseBody;
}

// ── Webhook Signature Verification ───────────────────────────────────────────

/**
 * Validates the HMAC-SHA512 signature that Monnify sends in the
 * `monnify-signature` header.
 *
 * Monnify computes:  HMAC_SHA512( webhookSecret, JSON.stringify(payload) )
 *
 * @param {string} signature   - Value of the `monnify-signature` header
 * @param {object} payload     - Parsed JSON body of the webhook
 * @returns {boolean}
 */
function validateWebhookSignature(signature, payload) {
  if (!WEBHOOK_SECRET) {
    console.warn('⚠️  MONNIFY_WEBHOOK_SECRET not set – skipping signature check');
    return true;
  }

  const computed = crypto
    .createHmac('sha512', WEBHOOK_SECRET)
    .update(JSON.stringify(payload))
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(computed,  'hex'),
    Buffer.from(signature, 'hex')
  );
}

module.exports = {
  createVirtualAccount,
  verifyTransaction,
  validateWebhookSignature,
};
