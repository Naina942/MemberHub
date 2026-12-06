const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function configuredOrigins() {
  const value = process.env.FRONTEND_ORIGINS || '';
  return value.split(',').map((origin) => origin.trim()).filter(Boolean).map((origin) => {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error('FRONTEND_ORIGINS must contain valid origins.');
    }
    if (
      parsed.origin !== origin
      || !['http:', 'https:'].includes(parsed.protocol)
      || parsed.username
      || parsed.password
    ) {
      throw new Error('FRONTEND_ORIGINS entries must be exact HTTP(S) origins without paths or credentials.');
    }
    return parsed.origin;
  });
}

function validateCorsConfiguration() {
  const origins = configuredOrigins();
  const environment = process.env.NODE_ENV || 'development';
  if (environment === 'production' && origins.length === 0) {
    throw new Error('FRONTEND_ORIGINS must be configured in production.');
  }
  return origins;
}

function isDevelopmentLocalOrigin(origin) {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:'
      && LOCAL_HOSTNAMES.has(parsed.hostname)
      && parsed.origin === origin;
  } catch {
    return false;
  }
}

const corsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }

    try {
      const explicitlyAllowed = configuredOrigins().includes(origin);
      const environment = process.env.NODE_ENV || 'development';
      const localDevelopmentOrigin = environment === 'development'
        && isDevelopmentLocalOrigin(origin);
      if (explicitlyAllowed || localDevelopmentOrigin) {
        callback(null, true);
        return;
      }
    } catch (error) {
      callback(error);
      return;
    }

    const error = new Error('Origin is not allowed.');
    error.code = 'CORS_ORIGIN_DENIED';
    error.status = 403;
    callback(error);
  },
  optionsSuccessStatus: 204,
};

module.exports = { corsOptions, validateCorsConfiguration };
