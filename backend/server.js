const path = require('path');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '.env');
const dotenvResult = dotenv.config({ path: envPath });

if (dotenvResult.error && dotenvResult.error.code !== 'ENOENT') {
  console.error('Unable to load backend/.env:', dotenvResult.error.code || dotenvResult.error.name);
}

const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const connectDB = require('./config/db');
const { corsOptions, validateCorsConfiguration } = require('./middleware/securityMiddleware');
const authRoutes = require('./routes/authRoutes');
const memberRoutes = require('./routes/memberRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const renewalRoutes = require('./routes/renewalRoutes');
const certificateRoutes = require('./routes/certificateRoutes');
const documentRoutes = require('./routes/documentRoutes');
const reportRoutes = require('./routes/reportRoutes');
const settingsRoutes = require('./routes/settingsRoutes');

const app = express();

app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '100kb' }));

app.use('/api/auth', authRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/renewals', renewalRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/settings', settingsRoutes);

app.get('/', (req, res) => {
  res.status(200).json({ message: 'MemberHub API is running' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const isCorsRejection = error.code === 'CORS_ORIGIN_DENIED';
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
    ? error.status
    : isCorsRejection ? 403 : 500;
  const message = isCorsRejection
    ? 'Origin is not allowed.'
    : status < 500 ? 'Invalid request.' : 'Internal server error.';
  if (status >= 500) {
    console.error('Request failed:', {
      method: req.method,
      route: req.route?.path || req.baseUrl || '/',
      name: error.name || 'Error',
      code: error.code || 'INTERNAL_ERROR',
    });
  }
  return res.status(status).json({ message });
});

const port = process.env.PORT || 5000;

async function startServer() {
  try {
    if (process.env.NODE_ENV === 'production') {
      const secret = process.env.JWT_SECRET;
      if (!secret || Buffer.byteLength(secret, 'utf8') < 32 || secret.includes('replace-with')) {
        throw new Error('Production JWT_SECRET must be a non-placeholder value of at least 32 bytes.');
      }
      validateCorsConfiguration();
    }
    await connectDB();
    return app.listen(port, () => {
      console.log(`MemberHub API listening on port ${port}`);
    });
  } catch (error) {
    console.error('Backend startup failed:', error.name || 'ConfigurationError');
    throw error;
  }
}

if (require.main === module) {
  startServer().catch(() => {
    process.exit(1);
  });
}

module.exports = app;
module.exports.startServer = startServer;
