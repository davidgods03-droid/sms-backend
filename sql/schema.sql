-- ============================================================
-- SMS Guardian - MySQL Schema
-- Run this file once to set up your database
-- ============================================================

CREATE DATABASE IF NOT EXISTS sms_guardian CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sms_guardian;

-- ------------------------------------------------------------
-- USERS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  email         VARCHAR(191)    NOT NULL,
  username      VARCHAR(100)    NOT NULL,
  password      VARCHAR(255)    NOT NULL,
  role          ENUM('user','admin') NOT NULL DEFAULT 'user',
  balance       DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
  status        ENUM('active','suspended','banned') NOT NULL DEFAULT 'active',
  kyc_verified  TINYINT(1)      NOT NULL DEFAULT 0,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- VIRTUAL ACCOUNTS  (one per user, created at registration)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS virtual_accounts (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id         INT UNSIGNED  NOT NULL,
  account_number  VARCHAR(20)   NOT NULL,
  account_name    VARCHAR(200)  NOT NULL,
  bank_name       VARCHAR(200)  NOT NULL,
  bank_code       VARCHAR(20)   NOT NULL DEFAULT '',
  contract_code   VARCHAR(100)  NOT NULL DEFAULT '',
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_va_user    (user_id),
  UNIQUE KEY uq_va_account (account_number),
  CONSTRAINT fk_va_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- TRANSACTIONS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
  id            INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED    NOT NULL,
  type          ENUM('credit','debit','transfer_in','transfer_out') NOT NULL,
  amount        DECIMAL(18,2)   NOT NULL,
  balance_after DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
  reference     VARCHAR(200)    NOT NULL,
  description   VARCHAR(500)    NOT NULL DEFAULT '',
  status        ENUM('pending','success','failed') NOT NULL DEFAULT 'pending',
  meta          JSON            NULL,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tx_reference (reference),
  KEY idx_tx_user   (user_id),
  KEY idx_tx_status (status),
  CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- SEED: default admin account
-- Password: Admin@1234  (change immediately after first login)
-- Hash generated with bcrypt rounds=12
-- ------------------------------------------------------------
INSERT IGNORE INTO users (email, username, password, role, status, kyc_verified)
VALUES (
  'admin@smsguardian.com',
  'admin',
  '$2b$12$e0NcpDdDenVYGDgAr4z7BuEJoFSjJv4nT2nN7YO3mT4gkZ5w0XGTW',
  'admin',
  'active',
  1
);
