const mongoose = require('mongoose');

const memberSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
  },
  phoneNumber: {
    type: String,
    required: true,
    trim: true,
    maxlength: 30,
  },
  membershipId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    maxlength: 80,
  },
  membershipType: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
    enum: ['Basic', 'Silver', 'Gold', 'Premium'],
  },
  joinDate: {
    type: Date,
    required: true,
  },
  expiryDate: {
    type: Date,
    required: true,
  },
  status: {
    type: String,
    enum: ['active', 'expired', 'pending'],
    default: 'pending',
    required: true,
  },
  address: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
  },
  profileImage: {
    type: String,
    default: null,
  },
  lastExpiryReminderFor: {
    type: Date,
    default: null,
  },
  lastExpiryReminderAt: {
    type: Date,
    default: null,
  },
  renewalRevision: {
    type: Number,
    default: 0,
    min: 0,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('Member', memberSchema);
