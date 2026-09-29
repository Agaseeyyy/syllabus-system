const fs = require('node:fs');
const multer = require('multer');
const templateUpload = require('../lib/upload');
const { assertValidDocxBuffer } = require('../utils/docx-validate');

module.exports = function uploadSingleTemplate(req, res, next) {
  templateUpload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: err.message });
    }

    if (err) {
      return next(err);
    }

    if (!req.file && req.method !== 'PUT') {
      return res.status(400).json({
        message: 'A file is required.',
      });
    }

    if (req.file) {
      try {
        assertValidDocxBuffer(fs.readFileSync(req.file.path));
      } catch (validateErr) {
        fs.unlink(req.file.path, () => {});
        return res.status(400).json({ message: validateErr.message });
      }
    }

    next();
  });
};
