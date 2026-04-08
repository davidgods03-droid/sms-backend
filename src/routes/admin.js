const express                    = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth');
const {
  getStats,
  getUsers,
  updateUserStatus,
  getAllTransactions,
} = require('../controllers/adminController');

const router = express.Router();

// Every admin route requires JWT + admin role
router.use(authenticate, requireAdmin);

router.get('/stats',               getStats);
router.get('/users',               getUsers);
router.patch('/users/:id/status',  updateUserStatus);
router.get('/transactions',        getAllTransactions);

module.exports = router;
