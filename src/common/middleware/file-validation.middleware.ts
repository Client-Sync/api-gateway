import { Request, Response, NextFunction } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import { AppError } from '../exceptions/app-error.js';

export const validateFileType = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    const singleFile = req.file as Express.Multer.File | undefined;

    const filesToValidate = files || (singleFile ? [singleFile] : []);

    if (filesToValidate.length === 0) {
      return next();
    }

    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/svg+xml',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'text/plain',
      'application/json',
      'application/zip',
      'application/x-zip-compressed',
    ];

    for (const file of filesToValidate) {
      const type = await fileTypeFromBuffer(file.buffer);
      const detectedMime = type?.mime || file.mimetype;

      if (!allowedMimeTypes.includes(detectedMime)) {
        throw new AppError(
          `Invalid file content detected for ${file.originalname}`,
          400,
        );
      }

      if (type) {
        file.mimetype = type.mime;
      }
    }

    next();
  } catch (err) {
    next(err);
  }
};
