const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOAD_DIRECTORY = path.resolve(__dirname, '..', 'uploads', 'member-documents');
const ALLOWED_MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const FILE_SIGNATURES = {
  '.jpg': (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  '.jpeg': (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  '.png': (buffer) => buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.webp': (buffer) => buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP',
  '.pdf': (buffer) => buffer.toString('ascii', 0, 5) === '%PDF-',
  '.doc': (buffer) => buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])),
  '.docx': (buffer) => buffer.length >= 4
    && buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])),
};

fs.mkdirSync(UPLOAD_DIRECTORY, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, callback) => callback(null, UPLOAD_DIRECTORY),
    filename: (req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      callback(null, `${crypto.randomBytes(16).toString('hex')}${extension}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MIME_TYPES[extension] !== file.mimetype) {
      callback(new Error('Only matching JPG, PNG, WEBP, PDF, DOC, or DOCX files are allowed.'));
      return;
    }
    callback(null, true);
  },
});

function uploadSingleDocument(req, res, next) {
  upload.single('file')(req, res, (error) => {
    if (error) {
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({
        success: false,
        message: status === 413 ? 'File size must not exceed 10 MB.' : 'The uploaded file type or request is invalid.',
      });
    }

    if (!req.file) {
      next();
      return;
    }

    const extension = path.extname(req.file.filename).toLowerCase();
    verifyFileSignature(req.file.path, FILE_SIGNATURES[extension])
      .then(async (valid) => {
        if (valid) {
          next();
          return;
        }
        try {
          await fs.promises.unlink(req.file.path);
        } catch (cleanupError) {
          if (cleanupError.code !== 'ENOENT') {
            console.error('Unable to remove rejected upload:', cleanupError.code || cleanupError.name);
            return res.status(500).json({
              success: false,
              message: 'The upload was rejected but its temporary file could not be removed.',
            });
          }
        }
        return res.status(400).json({
          success: false,
          message: 'File contents do not match the declared file type.',
        });
      })
      .catch(async (readError) => {
        console.error('Unable to verify uploaded file:', readError.code || readError.name);
        try {
          await fs.promises.unlink(req.file.path);
        } catch (cleanupError) {
          if (cleanupError.code !== 'ENOENT') {
            console.error('Unable to remove unverified upload:', cleanupError.code || cleanupError.name);
          }
        }
        return res.status(500).json({
          success: false,
          message: 'Unable to verify the uploaded file.',
        });
      });
  });
}

async function verifyFileSignature(filePath, matches) {
  const file = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(12);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    return matches(buffer.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

module.exports = { UPLOAD_DIRECTORY, uploadSingleDocument };
