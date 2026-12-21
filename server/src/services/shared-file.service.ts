import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { SAFE_IMAGE_EXTENSIONS, sharedUploadDir } from '../middleware/upload.js';
import { canModifySharedItem } from './shared-folder.service.js';

const fileInclude = {
  uploader: {
    select: {
      id: true,
      fullName: true,
      email: true,
      avatarUrl: true,
      systemRole: true,
    },
  },
  folder: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

function decodeUploadFileName(raw: string): string {
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (decoded && !decoded.includes('\uFFFD') && decoded !== raw) {
      return decoded;
    }
  } catch {
  }
  return raw;
}

function serializeSharedFile<
  T extends {
    id: string;
    storageName: string;
    fileName: string;
  },
>(record: T) {
  const ext = path.extname(record.fileName).toLowerCase();
  return {
    ...record,
    isImage: SAFE_IMAGE_EXTENSIONS.has(ext),
    downloadUrl: `${env.publicBaseUrl}/api/shared-files/${record.id}/download`,
  };
}

export class SharedFileService {
  async listFiles(filters: { folderId?: string | null; search?: string }) {
    const query = filters.search?.trim();
    const rows = await prisma.sharedFile.findMany({
      where: query
        ? {
            OR: [
              { fileName: { contains: query, mode: 'insensitive' } },
              { description: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {
            folderId: filters.folderId ?? null,
          },
      include: fileInclude,
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
    });

    return rows.map(serializeSharedFile);
  }

  async uploadFile(
    user: AuthUser,
    file: Express.Multer.File,
    input: { folderId?: string | null; description?: string },
  ) {
    const folderId = input.folderId ?? null;
    if (folderId) {
      const folder = await prisma.sharedFolder.findUnique({
        where: { id: folderId },
        select: { id: true },
      });
      if (!folder) {
        try {
          await fsPromises.unlink(path.join(sharedUploadDir, file.filename));
        } catch {
        }
        throw new HttpError(404, 'Thư mục đích không tồn tại');
      }
    }

    const fileName = decodeUploadFileName(file.originalname).trim() || file.filename;
    const created = await prisma.sharedFile.create({
      data: {
        folderId,
        fileName,
        storageName: file.filename,
        mimeType: file.mimetype || '',
        fileSize: file.size,
        description: (input.description ?? '').trim(),
        uploadedBy: user.id,
      },
      include: fileInclude,
    });

    return serializeSharedFile(created);
  }

  async getFileForDownload(id: string) {
    const record = await prisma.sharedFile.findUnique({
      where: { id },
      select: {
        id: true,
        fileName: true,
        storageName: true,
        mimeType: true,
      },
    });
    if (!record) {
      throw new HttpError(404, 'Không tìm thấy tệp tài liệu');
    }

    const safeStorageName = path.basename(record.storageName);
    const filePath = path.join(sharedUploadDir, safeStorageName);
    if (!fs.existsSync(filePath)) {
      throw new HttpError(410, 'Tệp không còn tồn tại trên máy chủ');
    }

    const ext = path.extname(record.fileName).toLowerCase();
    return {
      filePath,
      fileName: record.fileName,
      isSafeImage: SAFE_IMAGE_EXTENSIONS.has(ext),
    };
  }

  async updateFile(
    user: AuthUser,
    id: string,
    input: { fileName?: string; description?: string },
  ) {
    const existing = await prisma.sharedFile.findUnique({
      where: { id },
      select: { id: true, uploadedBy: true },
    });
    if (!existing) {
      throw new HttpError(404, 'Không tìm thấy tệp tài liệu');
    }
    if (!canModifySharedItem(user, existing.uploadedBy)) {
      throw new HttpError(403, 'Chỉ người tải lên hoặc Boss mới có quyền chỉnh sửa tệp này');
    }

    const updated = await prisma.sharedFile.update({
      where: { id },
      data: {
        ...(input.fileName !== undefined ? { fileName: input.fileName.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      },
      include: fileInclude,
    });

    return serializeSharedFile(updated);
  }

  async deleteFile(user: AuthUser, id: string): Promise<void> {
    const existing = await prisma.sharedFile.findUnique({
      where: { id },
      select: { id: true, uploadedBy: true, storageName: true },
    });
    if (!existing) {
      throw new HttpError(404, 'Không tìm thấy tệp tài liệu');
    }
    if (!canModifySharedItem(user, existing.uploadedBy)) {
      throw new HttpError(403, 'Chỉ người tải lên hoặc Boss mới có quyền xóa tệp này');
    }

    await prisma.sharedFile.delete({ where: { id } });

    const diskPath = path.join(sharedUploadDir, path.basename(existing.storageName));
    try {
      await fsPromises.unlink(diskPath);
    } catch {
    }
  }
}
