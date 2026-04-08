const express          = require('express');
const rateLimit        = require('express-rate-limit');
const { authenticate } = require('../middleware/auth');
const { transfer }     = require('../controllers/transferController');

const router = express.Router();

const transferLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max:      5,
  message:  { message: 'Too many transfer requests, slow down' },
});

router.post('/', authenticate, transferLimiter, transfer);

module.exports = router;
