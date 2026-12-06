const mongoose = require('mongoose');

const memberDocumentSchema = new mongoose.Schema({
  member: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Member',
    required: true,
    index: true,
  },
  category: {
    type: String,
    enum: ['profile-image', 'document'],
    required: true,
  },
  originalName: {
    type: String,
    required: true,
    maxlength: 120,
  },
  storageName: {
    type: String,
    required: true,
    unique: true,
  },
  mimeType: {
    type: String,
    required: true,
  },
  size: {
    type: Number,
    required: true,
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('MemberDocument', memberDocumentSchema);
