const WorkspaceSettings = require('../models/WorkspaceSettings');

function emailIsConfigured() {
  const emailPort = Number(process.env.EMAIL_PORT || 587);
  return Boolean(
    process.env.EMAIL_HOST
    && process.env.EMAIL_USER
    && process.env.EMAIL_PASS
    && Number.isInteger(emailPort)
    && emailPort > 0
    && emailPort <= 65535,
  );
}

async function getPublicSettings(req, res, next) {
  try {
    const saved = await WorkspaceSettings.findById('workspace').lean();
    return res.status(200).json({
      success: true,
      data: {
        organizationName: saved?.organizationName || process.env.ORGANIZATION_NAME || 'MemberHub',
        emailNotificationsEnabled: saved?.emailNotificationsEnabled ?? true,
        expiryRemindersEnabled: saved?.expiryRemindersEnabled ?? true,
        emailConfigured: emailIsConfigured(),
        renewalTermMonths: 12,
        maximumUploadBytes: 10 * 1024 * 1024,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function updatePublicSettings(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ success: false, message: 'A JSON object is required.' });
  }

  const allowedFields = [
    'organizationName',
    'emailNotificationsEnabled',
    'expiryRemindersEnabled',
  ];
  const suppliedFields = Object.keys(body).filter((field) => allowedFields.includes(field));
  if (suppliedFields.length === 0 || suppliedFields.length !== Object.keys(body).length) {
    return res.status(400).json({ success: false, message: 'Provide valid workspace settings to update.' });
  }

  const updates = {};
  if (Object.prototype.hasOwnProperty.call(body, 'organizationName')) {
    if (
      typeof body.organizationName !== 'string'
      || !body.organizationName.trim()
      || body.organizationName.trim().length > 120
    ) {
      return res.status(400).json({
        success: false,
        message: 'organizationName must be a non-empty string of at most 120 characters.',
      });
    }
    updates.organizationName = body.organizationName.trim();
  }
  for (const field of ['emailNotificationsEnabled', 'expiryRemindersEnabled']) {
    if (
      Object.prototype.hasOwnProperty.call(body, field)
      && typeof body[field] !== 'boolean'
    ) {
      return res.status(400).json({ success: false, message: `${field} must be a boolean.` });
    }
    if (Object.prototype.hasOwnProperty.call(body, field)) updates[field] = body[field];
  }

  try {
    const update = { $set: updates };
    if (!Object.prototype.hasOwnProperty.call(updates, 'organizationName')) {
      update.$setOnInsert = {
        organizationName: process.env.ORGANIZATION_NAME || 'MemberHub',
      };
    }
    const settings = await WorkspaceSettings.findByIdAndUpdate(
      'workspace',
      update,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return res.status(200).json({
      success: true,
      message: 'Workspace settings updated successfully.',
      data: {
        organizationName: settings.organizationName,
        emailNotificationsEnabled: settings.emailNotificationsEnabled,
        expiryRemindersEnabled: settings.expiryRemindersEnabled,
        emailConfigured: emailIsConfigured(),
        renewalTermMonths: 12,
        maximumUploadBytes: 10 * 1024 * 1024,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getPublicSettings, updatePublicSettings };
