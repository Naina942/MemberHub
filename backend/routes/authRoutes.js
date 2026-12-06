const express = require('express');
const {
  changeAdminPassword,
  getAdminProfile,
  loginAdmin,
  registerAdmin,
  updateAdminProfile,
} = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const {
  loginLimiter,
  passwordChangeLimiter,
  profileUpdateLimiter,
  registrationLimiter,
} = require('../middleware/rateLimiters');

const router = express.Router();

router.post('/register', registrationLimiter, registerAdmin);
router.post('/login', loginLimiter, loginAdmin);
router.get('/me', authMiddleware, getAdminProfile);
router.put('/me', authMiddleware, profileUpdateLimiter, updateAdminProfile);
router.patch('/me/password', authMiddleware, passwordChangeLimiter, changeAdminPassword);

module.exports = router;
