const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  deleteDocument,
  downloadDocument,
  getMemberDocuments,
  uploadMemberDocument,
} = require('../controllers/documentController');
const { uploadSingleDocument } = require('../middleware/uploadMiddleware');

const router = express.Router();

router.use(authMiddleware);
router.get('/members/:memberId', getMemberDocuments);
router.post('/members/:memberId', uploadSingleDocument, uploadMemberDocument);
router.get('/:documentId/download', downloadDocument);
router.delete('/:documentId', deleteDocument);

module.exports = router;
