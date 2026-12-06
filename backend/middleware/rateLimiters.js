const { rateLimit } = require('express-rate-limit');

function createLimiter(windowMs, limit, message) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message },
    handler(req, res, next, options) {
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      return res.status(options.statusCode).json(options.message);
    },
  });
}

const loginLimiter = createLimiter(
  15 * 60 * 1000,
  5,
  'Too many sign-in attempts. Try again later.',
);
const registrationLimiter = createLimiter(
  60 * 60 * 1000,
  5,
  'Too many admin registration attempts. Try again later.',
);
const profileUpdateLimiter = createLimiter(
  15 * 60 * 1000,
  10,
  'Too many profile-update attempts. Try again later.',
);
const passwordChangeLimiter = createLimiter(
  15 * 60 * 1000,
  5,
  'Too many password-change attempts. Try again later.',
);

module.exports = {
  loginLimiter,
  passwordChangeLimiter,
  profileUpdateLimiter,
  registrationLimiter,
};
