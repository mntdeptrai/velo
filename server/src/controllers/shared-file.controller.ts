import type { Request, Response } from 'express';
import { z } from 'zod';
import { HttpError, type AuthenticatedRequest } from '../middleware/auth.js';
import type { SharedFileService } from '../services/shared-file.service.js';

const listFilesQuerySchema = z.object({
  folderId: z.string().uuid().optional(),
  search: z.string().max(120).optional(),
});

const uploadFileBodySchema = z.object({
  folderId: z
    .string()
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  description: z.string().max(500).optional(),
});

const updateFileSchema = z
  .object({
    fileName: z.string().trim().min(1, 'Tên tệp không được để trống').max(255).optional(),
    description: z.string().max(500).optional(),
  })
  .refine((v) => v.fileName !== undefined || v.description !== undefined, {
    message: 'Cần ít nhất một trường để cập nhật',
  });

export class SharedFileController {
  constructor(private readonly sharedFileService: SharedFileService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const query = listFilesQuerySchema.parse(req.query);
    const files = await this.sharedFileService.listFiles({
      folderId: query.folderId ?? null,
      search: query.search,
    });
    res.json({ data: files });
  };

  upload = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    if (!req.file) {
      throw new HttpError(400, 'Vui lòng chọn tệp để tải lên');
    }
    const payload = uploadFileBodySchema.parse(req.body ?? {});
    const created = await this.sharedFileService.uploadFile(authReq.user, req.file, {
      folderId: payload.folderId ?? null,
      description: payload.description,
    });
    res.status(201).json({ data: created });
  };

  download = async (req: Request, res: Response): Promise<void> => {
    const { filePath, fileName, isSafeImage } = await this.sharedFileService.getFileForDownload(
      String(req.params.id),
    );
    const forceDownload = req.query.download === '1';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${isSafeImage && !forceDownload ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.sendFile(filePath);
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = updateFileSchema.parse(req.body);
    const updated = await this.sharedFileService.updateFile(
      authReq.user,
      String(req.params.id),
      payload,
    );
    res.json({ data: updated });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.sharedFileService.deleteFile(authReq.user, String(req.params.id));
    res.status(204).send();
  };
}
