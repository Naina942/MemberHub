const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  getRenewalCandidates,
  getRenewalHistory,
  renewMembership,
  sendRenewalReminder,
} = require('../controllers/renewalController');

const router = express.Router();

router.use(authMiddleware);
router.get('/', getRenewalCandidates);
router.get('/:memberId/history', getRenewalHistory);
router.post('/:memberId/renew', renewMembership);
router.post('/:memberId/reminder', sendRenewalReminder);

module.exports = router;
