const mongoose = require('mongoose');

const membershipRenewalSchema = new mongoose.Schema({
  member: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Member',
    required: true,
    index: true,
  },
  previousExpiryDate: {
    type: Date,
    required: true,
  },
  newExpiryDate: {
    type: Date,
    required: true,
  },
  membershipType: {
    type: String,
    required: true,
  },
  durationMonths: {
    type: Number,
    enum: [2, 4, 6, 12],
    default: 12,
  },
  renewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  idempotencyKey: {
    type: String,
    trim: true,
    maxlength: 128,
    unique: true,
    sparse: true,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('MembershipRenewal', membershipRenewalSchema);
