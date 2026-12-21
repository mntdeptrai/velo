import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { SharedFolderService } from '../services/shared-folder.service.js';

const listFoldersQuerySchema = z.object({
  parentId: z.string().uuid().optional(),
  search: z.string().max(120).optional(),
});

const createFolderSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên thư mục').max(120),
  parentId: z.string().uuid().nullable().optional(),
});

const renameFolderSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên thư mục').max(120),
});

export class SharedFolderController {
  constructor(private readonly sharedFolderService: SharedFolderService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const query = listFoldersQuerySchema.parse(req.query);
    const folders = await this.sharedFolderService.listFolders({
      parentId: query.parentId ?? null,
      search: query.search,
    });
    res.json({ data: folders });
  };

  getBreadcrumbs = async (req: Request, res: Response): Promise<void> => {
    const breadcrumbs = await this.sharedFolderService.getBreadcrumbs(String(req.params.id));
    res.json({ data: breadcrumbs });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = createFolderSchema.parse(req.body);
    const folder = await this.sharedFolderService.createFolder(authReq.user, payload);
    res.status(201).json({ data: folder });
  };

  rename = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = renameFolderSchema.parse(req.body);
    const folder = await this.sharedFolderService.renameFolder(
      authReq.user,
      String(req.params.id),
      payload.name,
    );
    res.json({ data: folder });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.sharedFolderService.deleteFolder(authReq.user, String(req.params.id));
    res.status(204).send();
  };
}
