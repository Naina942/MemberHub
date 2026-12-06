const { timingSafeEqual } = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_BYTES = 72;
const JWT_EXPIRY = '1h';

function isValidEmail(email) {
  return typeof email === 'string'
    && email.trim().length <= 254
    && EMAIL_PATTERN.test(email.trim());
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  return secret && Buffer.byteLength(secret, 'utf8') >= 32 ? secret : null;
}

function safeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function registrationKeyMatches(providedKey, configuredKey) {
  const providedBuffer = Buffer.from(providedKey, 'utf8');
  const configuredBuffer = Buffer.from(configuredKey, 'utf8');

  return providedBuffer.length === configuredBuffer.length
    && timingSafeEqual(providedBuffer, configuredBuffer);
}

async function registerAdmin(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ message: 'A JSON object is required.' });
  }

  const { name, email, password, registrationKey } = body;

  if (
    typeof name !== 'string'
    || !name.trim()
    || name.trim().length > 100
    || !isValidEmail(email)
    || typeof password !== 'string'
    || password.length < 8
    || Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    return res.status(400).json({
      message: 'Provide a name, valid email, and password between 8 and 72 UTF-8 bytes.',
    });
  }

  const configuredKey = process.env.ADMIN_REGISTRATION_KEY;
  if (!configuredKey) {
    return res.status(503).json({ message: 'Admin registration is not configured.' });
  }

  if (
    typeof registrationKey !== 'string'
    || !registrationKeyMatches(registrationKey, configuredKey)
  ) {
    return res.status(403).json({ message: 'Invalid admin registration key.' });
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
    });

    return res.status(201).json({
      message: 'Admin registered successfully.',
      user: safeUser(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    return next(error);
  }
}

async function loginAdmin(req, res, next) {
  const body = req.body;
  if (
    !body
    || typeof body !== 'object'
    || Array.isArray(body)
    || !isValidEmail(body.email)
    || typeof body.password !== 'string'
    || body.password.length === 0
    || Buffer.byteLength(body.password, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    return res.status(400).json({ message: 'Provide a valid email and password.' });
  }

  const secret = getJwtSecret();
  if (!secret) {
    return res.status(503).json({ message: 'Authentication is not configured.' });
  }

  try {
    const email = body.email.trim().toLowerCase();
    const user = await User.findOne({ email }).select('+password');
    if (!user || !(await bcrypt.compare(body.password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Admin access is required.' });
    }

    const token = jwt.sign(
      { sub: user._id.toString(), role: user.role },
      secret,
      { expiresIn: JWT_EXPIRY, algorithm: 'HS256' },
    );

    return res.status(200).json({ token, user: safeUser(user) });
  } catch (error) {
    return next(error);
  }
}

function getAdminProfile(req, res) {
  return res.status(200).json({ user: safeUser(req.user) });
}

async function updateAdminProfile(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ message: 'A JSON object is required.' });
  }

  const allowedFields = ['name', 'email'];
  const suppliedFields = Object.keys(body).filter((field) => allowedFields.includes(field));
  if (suppliedFields.length === 0 || suppliedFields.length !== Object.keys(body).length) {
    return res.status(400).json({ message: 'Provide a name or email to update.' });
  }
  if (
    Object.prototype.hasOwnProperty.call(body, 'name')
    && (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100)
  ) {
    return res.status(400).json({ message: 'name must be a non-empty string of at most 100 characters.' });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'email') && !isValidEmail(body.email)) {
    return res.status(400).json({ message: 'Provide a valid email address.' });
  }

  if (body.name !== undefined) req.user.name = body.name.trim();
  if (body.email !== undefined) req.user.email = body.email.trim().toLowerCase();

  try {
    await req.user.save();
    return res.status(200).json({ message: 'Profile updated successfully.', user: safeUser(req.user) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    return next(error);
  }
}

async function changeAdminPassword(req, res, next) {
  const body = req.body;
  if (
    !body
    || typeof body !== 'object'
    || Array.isArray(body)
    || typeof body.currentPassword !== 'string'
    || Buffer.byteLength(body.currentPassword, 'utf8') > MAX_PASSWORD_BYTES
    || typeof body.newPassword !== 'string'
    || body.newPassword.length < 8
    || Buffer.byteLength(body.newPassword, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    return res.status(400).json({
      message: 'Provide the current password and a new password between 8 and 72 UTF-8 bytes.',
    });
  }
  if (body.currentPassword === body.newPassword) {
    return res.status(400).json({ message: 'The new password must be different from the current password.' });
  }

  try {
    const user = await User.findById(req.user._id).select('+password');
    if (!user || !(await bcrypt.compare(body.currentPassword, user.password))) {
      return res.status(401).json({ message: 'Current password is incorrect.' });
    }
    user.password = body.newPassword;
    await user.save();
    return res.status(200).json({ message: 'Password changed successfully.' });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  changeAdminPassword,
  getAdminProfile,
  loginAdmin,
  registerAdmin,
  updateAdminProfile,
};
