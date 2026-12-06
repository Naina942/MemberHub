const mongoose = require('mongoose');

const workspaceSettingsSchema = new mongoose.Schema({
  _id: {
    type: String,
    default: 'workspace',
  },
  organizationName: {
    type: String,
    trim: true,
    required: true,
    maxlength: 120,
  },
  emailNotificationsEnabled: {
    type: Boolean,
    default: true,
  },
  expiryRemindersEnabled: {
    type: Boolean,
    default: true,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('WorkspaceSettings', workspaceSettingsSchema);
