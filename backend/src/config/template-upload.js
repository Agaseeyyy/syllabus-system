const multer = require('multer');
const path = require('node:path');

// Configure storage for uploaded files
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = 'uploads/templates';
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    const name = path.basename(file.originalname, ext);

    cb(null, `${name}-${uniqueSuffix}${ext}`);
  },
});

// File filter to accept only .docx files
const fileFilter = (req, file, cb) => {
  const allowedMimeType =
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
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
