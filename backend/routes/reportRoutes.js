const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { exportReportCsv, getReports } = require('../controllers/reportController');

const router = express.Router();

router.use(authMiddleware);
router.get('/export.csv', exportReportCsv);
router.get('/', getReports);

module.exports = router;
