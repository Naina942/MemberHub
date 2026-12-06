const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  getPublicSettings,
  updatePublicSettings,
} = require('../controllers/settingsController');

const router = express.Router();

router.get('/', authMiddleware, getPublicSettings);
router.put('/', authMiddleware, updatePublicSettings);

module.exports = router;
