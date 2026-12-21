import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../config/prisma.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { sharedUploadDir } from '../middleware/upload.js';

const folderInclude = {
  creator: {
    select: {
      id: true,
      fullName: true,
      email: true,
      avatarUrl: true,
      systemRole: true,
    },
  },
  _count: {
    select: {
      children: true,
      files: true,
    },
  },
} as const;

export function canModifySharedItem(user: AuthUser, ownerId: string): boolean {
  return user.systemRole === 'boss' || user.id === ownerId;
}

export class SharedFolderService {
  async listFolders(filters: { parentId?: string | null; search?: string }) {
    const query = filters.search?.trim();
    if (query) {
      return prisma.sharedFolder.findMany({
        where: {
          name: { contains: query, mode: 'insensitive' },
        },
        include: folderInclude,
        orderBy: [{ name: 'asc' }],
        take: 200,
      });
    }

    return prisma.sharedFolder.findMany({
      where: {
        parentId: filters.parentId ?? null,
      },
      include: folderInclude,
      orderBy: [{ name: 'asc' }],
      take: 200,
    });
  }

  async getBreadcrumbs(folderId: string) {
    const allFolders = await prisma.sharedFolder.findMany({
      select: { id: true, name: true, parentId: true },
      take: 2000,
    });
    const byId = new Map(allFolders.map((f) => [f.id, f]));
    const chain: { id: string; name: string }[] = [];
    const visited = new Set<string>();

    let current = byId.get(folderId);
    if (!current) {
      throw new HttpError(404, 'Không tìm thấy thư mục');
    }

    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      chain.unshift({ id: current.id, name: current.name });
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }

    return chain;
  }

  async createFolder(user: AuthUser, input: { name: string; parentId?: string | null }) {
    const cleanName = input.name.trim();
    const parentId = input.parentId ?? null;

    if (parentId) {
      const parent = await prisma.sharedFolder.findUnique({
        where: { id: parentId },
        select: { id: true },
      });
      if (!parent) {
        throw new HttpError(404, 'Thư mục cha không tồn tại');
      }
    }

    const duplicate = await prisma.sharedFolder.findFirst({
      where: {
        parentId,
        name: { equals: cleanName, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new HttpError(409, 'Thư mục cùng tên đã tồn tại ở vị trí này');
    }

    return prisma.sharedFolder.create({
      data: {
        name: cleanName,
        parentId,
        createdBy: user.id,
      },
      include: folderInclude,
    });
  }

  async renameFolder(user: AuthUser, id: string, name: string) {
    const existing = await prisma.sharedFolder.findUnique({
      where: { id },
      select: { id: true, parentId: true, createdBy: true },
    });
    if (!existing) {
      throw new HttpError(404, 'Không tìm thấy thư mục');
    }
    if (!canModifySharedItem(user, existing.createdBy)) {
      throw new HttpError(403, 'Chỉ người tạo thư mục hoặc Boss mới có quyền đổi tên');
    }

    const cleanName = name.trim();
    const duplicate = await prisma.sharedFolder.findFirst({
      where: {
        parentId: existing.parentId,
        id: { not: id },
        name: { equals: cleanName, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new HttpError(409, 'Thư mục cùng tên đã tồn tại ở vị trí này');
    }

    return prisma.sharedFolder.update({
      where: { id },
      data: { name: cleanName },
      include: folderInclude,
    });
  }

  async deleteFolder(user: AuthUser, id: string): Promise<void> {
    const existing = await prisma.sharedFolder.findUnique({
      where: { id },
      select: { id: true, createdBy: true },
    });
    if (!existing) {
      throw new HttpError(404, 'Không tìm thấy thư mục');
    }
    if (!canModifySharedItem(user, existing.createdBy)) {
      throw new HttpError(403, 'Chỉ người tạo thư mục hoặc Boss mới có quyền xóa');
    }

    const allFolders = await prisma.sharedFolder.findMany({
      select: { id: true, parentId: true },
      take: 5000,
    });
    const childrenByParent = new Map<string, string[]>();
    for (const folder of allFolders) {
      if (!folder.parentId) continue;
      const list = childrenByParent.get(folder.parentId) ?? [];
      list.push(folder.id);
      childrenByParent.set(folder.parentId, list);
    }

    const subtreeIds: string[] = [];
    const queue = [id];
    const visited = new Set<string>([id]);
    while (queue.length > 0) {
      const current = queue.shift()!;
      subtreeIds.push(current);
      for (const childId of childrenByParent.get(current) ?? []) {
        if (!visited.has(childId)) {
          visited.add(childId);
          queue.push(childId);
        }
      }
    }

    const filesInSubtree = await prisma.sharedFile.findMany({
      where: { folderId: { in: subtreeIds } },
      select: { storageName: true },
    });

    await prisma.sharedFolder.delete({ where: { id } });

    await Promise.all(
      filesInSubtree.map(async (f) => {
        const diskPath = path.join(sharedUploadDir, path.basename(f.storageName));
        try {
          await fs.unlink(diskPath);
        } catch {
        }
      }),
    );
  }
}
