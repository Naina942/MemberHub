const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');

async function authMiddleware(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    return res.status(503).json({ message: 'Authentication is not configured.' });
  }

  const authorization = req.get('Authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(\S+)$/i);
  if (!tokenMatch) {
    return res.status(401).json({ message: 'A valid Bearer token is required.' });
  }

  try {
    const payload = jwt.verify(tokenMatch[1], secret, {
      algorithms: ['HS256'],
      maxAge: '1h',
    });
    if (
      !payload
      || typeof payload !== 'object'
      || typeof payload.sub !== 'string'
      || typeof payload.exp !== 'number'
      || payload.exp <= Math.floor(Date.now() / 1000)
      || !mongoose.isValidObjectId(payload.sub)
    ) {
      return res.status(401).json({ message: 'Invalid or expired token.' });
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ message: 'Invalid or expired token.' });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Admin access is required.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Invalid or expired token.' });
    }
    return next(error);
  }
}

module.exports = authMiddleware;
