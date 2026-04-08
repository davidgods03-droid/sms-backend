const express  = require('express');
const { authenticate } = require('../middleware/auth');
const { getProfile, getWallet, getTransactions } = require('../controllers/userController');

const router = express.Router();

// All user routes require a valid JWT
router.use(authenticate);

router.get('/profile',      getProfile);
router.get('/wallet',       getWallet);
router.get('/transactions', getTransactions);

module.exports = router;
