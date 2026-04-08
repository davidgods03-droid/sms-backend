# SMS Guardian — Backend Deployment Guide

## File Structure

```
sms-backend/
├── src/
│   ├── index.js                      ← Express app entry point
│   ├── config/
│   │   ├── db.js                     ← MySQL connection pool
│   │   └── monnify.js                ← Monnify API service
│   ├── middleware/
│   │   └── auth.js                   ← JWT + role middleware
│   ├── controllers/
│   │   ├── authController.js         ← Register / Login
│   │   ├── userController.js         ← Profile / Wallet / Transactions
│   │   ├── transferController.js     ← User-to-user transfers
│   │   ├── webhookController.js      ← Monnify payment webhook
│   │   └── adminController.js        ← Admin panel endpoints
│   └── routes/
│       ├── auth.js
│       ├── user.js
│       ├── transfer.js
│       ├── webhook.js
│       └── admin.js
├── sql/
│   └── schema.sql                    ← Run once to set up database
├── .env.example                      ← Copy to .env and fill in values
├── .gitignore
└── package.json
```

---

## API Reference

| Method | Endpoint                        | Auth     | Description                        |
|--------|---------------------------------|----------|------------------------------------|
| POST   | `/api/auth/register`            | None     | Register new user                  |
| POST   | `/api/auth/login`               | None     | Login, returns JWT                 |
| GET    | `/api/user/profile`             | JWT      | Get profile + virtual account      |
| GET    | `/api/user/wallet`              | JWT      | Get current balance                |
| GET    | `/api/user/transactions`        | JWT      | Get transaction history            |
| POST   | `/api/transfer`                 | JWT      | Transfer funds by email            |
| POST   | `/api/webhook/monnify`          | Sig only | Monnify payment notification       |
| GET    | `/api/admin/stats`              | Admin    | Platform-wide stats                |
| GET    | `/api/admin/users`              | Admin    | List all users                     |
| PATCH  | `/api/admin/users/:id/status`   | Admin    | Suspend / ban / activate user      |
| GET    | `/api/admin/transactions`       | Admin    | All transactions                   |
| GET    | `/health`                       | None     | Health check (used by Railway)     |

---

## Step-by-Step Deployment on Railway

### Step 1 — Push your backend to GitHub

```bash
cd sms-backend
git init
git add .
git commit -m "Initial backend"
# Create a new repo on github.com, then:
git remote add origin https://github.com/YOUR_USERNAME/sms-backend.git
git push -u origin main
```

---

### Step 2 — Create a MySQL database on Railway

1. Go to [railway.app](https://railway.app) and log in.
2. Click **New Project → Add a service → Database → MySQL**.
3. Wait for it to provision (30–60 seconds).
4. Click the MySQL service → **Variables** tab.
5. Copy these values — you'll need them shortly:
   - `MYSQLHOST`
   - `MYSQLPORT`
   - `MYSQLUSER`
   - `MYSQLPASSWORD`
   - `MYSQLDATABASE`

---

### Step 3 — Import the SQL schema

Still in Railway's MySQL service:

1. Click the **Data** tab → **Query**.
2. Paste the entire contents of `sql/schema.sql`.
3. Click **Run**. This creates all tables and the default admin account.

Alternatively, use a GUI like **TablePlus** or **DBeaver**:
- Connect using the credentials from Step 2.
- Run `schema.sql` from File → Open File.

---

### Step 4 — Deploy the Node.js backend on Railway

1. In the same Railway project, click **New Service → GitHub Repo**.
2. Select your `sms-backend` repository.
3. Railway auto-detects Node.js and runs `npm start`.

---

### Step 5 — Set environment variables in Railway

In your Node.js service → **Variables** tab, add:

```
NODE_ENV=production
PORT=5000

JWT_SECRET=<run: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))">
JWT_EXPIRES_IN=7d

DB_HOST=<MYSQLHOST from Step 2>
DB_PORT=<MYSQLPORT from Step 2>
DB_USER=<MYSQLUSER from Step 2>
DB_PASSWORD=<MYSQLPASSWORD from Step 2>
DB_NAME=<MYSQLDATABASE from Step 2>

FRONTEND_URL=https://yourdomain.com

MONNIFY_BASE_URL=https://api.monnify.com
MONNIFY_API_KEY=<from Monnify dashboard>
MONNIFY_SECRET_KEY=<from Monnify dashboard>
MONNIFY_CONTRACT_CODE=<from Monnify dashboard>
MONNIFY_WEBHOOK_SECRET=<any strong random string you choose>
```

After adding variables, Railway will automatically redeploy.

---

### Step 6 — Get your public backend URL

1. In the Railway Node.js service → **Settings** → **Networking**.
2. Click **Generate Domain** — you'll get something like:
   `https://sms-backend-production.up.railway.app`
3. Verify it works:
   ```
   https://sms-backend-production.up.railway.app/health
   ```
   Should return: `{ "status": "ok" }`

---

### Step 7 — Configure Monnify Webhook

1. Log in to your [Monnify Dashboard](https://app.monnify.com).
2. Go to **Settings → API Keys & Webhooks**.
3. Set your webhook URL to:
   ```
   https://sms-backend-production.up.railway.app/api/webhook/monnify
   ```
4. Set the **Webhook Secret** to the same value you used for `MONNIFY_WEBHOOK_SECRET`.
5. Enable the **SUCCESSFUL_TRANSACTION** event.

---

### Step 8 — Connect your React frontend

In your React project root, create or update `.env`:

```
VITE_API_URL=https://sms-backend-production.up.railway.app/api
```

Rebuild and redeploy the frontend:

```bash
npm run build
# Copy .htaccess into dist/ then upload dist/ to Hostinger
```

---

## Admin Login

After running the schema, the default admin credentials are:

| Field    | Value                    |
|----------|--------------------------|
| Email    | `admin@smsguardian.com`  |
| Password | `Admin@1234`             |

**Change this immediately** after first login via your database or by adding a change-password endpoint.

---

## Monnify Account Setup Checklist

- [ ] Create account at [monnify.com](https://monnify.com)
- [ ] Complete business verification (KYC)
- [ ] Note your **API Key**, **Secret Key**, and **Contract Code** from the dashboard
- [ ] Set webhook URL to your Railway backend URL + `/api/webhook/monnify`
- [ ] Set and copy your **Webhook Secret**
- [ ] Test with Monnify's sandbox environment first (`MONNIFY_BASE_URL=https://sandbox.monnify.com`)

---

## How the Payment Flow Works

```
User sees their virtual account (bank + account number)
        ↓
User sends money to that account (bank transfer)
        ↓
Monnify detects the payment
        ↓
Monnify calls POST /api/webhook/monnify  ← your backend
        ↓
Backend verifies the signature (security)
        ↓
Backend calls Monnify API to double-check the payment
        ↓
Backend credits user's wallet in MySQL
        ↓
User refreshes dashboard → sees updated balance ✅
```

---

## Security Notes

- Webhook signature is verified using HMAC-SHA512 — no one can fake a payment
- All SQL queries use prepared statements — no SQL injection possible
- Passwords are hashed with bcrypt (12 rounds)
- JWT expires in 7 days by default
- Rate limiting on auth routes (10 req / 15 min) and transfers (5 req / min)
- Admin routes are double-protected: JWT + role check
