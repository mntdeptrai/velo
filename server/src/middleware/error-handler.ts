import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { ZodError } from 'zod';
import { HttpError } from './auth.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const isSharedUpload = Boolean(req.originalUrl?.includes('/shared-files'));
      res.status(413).json({
        error: isSharedUpload
          ? 'Tệp vượt quá dung lượng cho phép (tối đa 1GB)'
          : 'Tệp vượt quá dung lượng cho phép (tối đa 20MB)',
      });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') {
      res.status(404).json({ error: 'Không tìm thấy dữ liệu yêu cầu' });
      return;
    }
    if (err.code === 'P2002') {
      res.status(409).json({ error: 'Dữ liệu đã tồn tại' });
      return;
    }
    if (err.code === 'P2003') {
      res.status(400).json({ error: 'Dữ liệu tham chiếu không hợp lệ' });
      return;
    }
  }

  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}
