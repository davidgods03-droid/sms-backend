const express               = require('express');
const { monnifyWebhook }    = require('../controllers/webhookController');

const router = express.Router();

// Monnify sends JSON – express.json() is already applied globally in index.js
router.post('/monnify', monnifyWebhook);

module.exports = router;
