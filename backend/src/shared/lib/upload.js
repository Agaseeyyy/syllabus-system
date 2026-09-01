const fs = require('node:fs');
const multer = require('multer');
const path = require('node:path');
const { DOCX_MIME_TYPE } = require('../constants/http');

// Configure storage for uploaded files
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.resolve(process.cwd(), 'uploads/templates');
    try {
      fs.mkdirSync(uploadPath, { recursive: true });
      cb(null, uploadPath);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    // sanitize user-supplied stem to prevent disposition/XSS injection
    const rawName = path.basename(file.originalname, ext);
    const name = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 60) || "file";

    cb(null, `${name}-${uniqueSuffix}${ext}`);
  },
});

// File filter to accept only .docx files
const fileFilter = (req, file, cb) => {
  const allowedMimeType = DOCX_MIME_TYPE;
  const allowedExtension = '.docx';

  const fileExtension = path.extname(file.originalname).toLowerCase();

  if (file.mimetype === allowedMimeType && fileExtension === allowedExtension) {
    cb(null, true); // Accept
  } else {
    // Reject with a clear error message
    cb(new Error('Invalid file type. Only .docx files are allowed!'), false);
  }
};

// Initialize multer with the defined storage, file filter, and limits
const templateUpload = multer({
  storage: storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
  },
});

module.exports = templateUpload;
