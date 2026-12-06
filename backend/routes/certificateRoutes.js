const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  downloadCertificate,
  generateCertificate,
  getMemberCertificates,
  regenerateCertificate,
} = require('../controllers/certificateController');

const router = express.Router();

router.use(authMiddleware);
router.get('/members/:memberId', getMemberCertificates);
router.post('/members/:memberId', generateCertificate);
router.post('/:certificateId/regenerate', regenerateCertificate);
router.get('/:certificateId/download', downloadCertificate);

module.exports = router;
