const multer = require('multer');
const templateUpload = require('../config/template-upload');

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
        message: 'File is required',
      });
    }

    next();
  });
};
