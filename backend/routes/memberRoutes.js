const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  createMember,
  deleteMember,
  getMember,
  getMembers,
  updateMember,
} = require('../controllers/memberController');

const router = express.Router();

router.post('/', authMiddleware, createMember);
router.get('/', authMiddleware, getMembers);
router.get('/:id', authMiddleware, getMember);
router.put('/:id', authMiddleware, updateMember);
router.delete('/:id', authMiddleware, deleteMember);

module.exports = router;
