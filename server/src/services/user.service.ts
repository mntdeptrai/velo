import bcrypt from 'bcryptjs';
import type { SystemRole } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/auth.js';
import { disconnectUserSockets } from '../socket/emitter.js';
import { publicUserSelect } from './auth.service.js';

export class UserService {
  listUsers() {
    return prisma.user.findMany({
      select: publicUserSelect,
      orderBy: [{ systemRole: 'asc' }, { fullName: 'asc' }],
      take: 200,
    });
  }

  async createUser(input: {
    fullName: string;
    email: string;
    password: string;
    systemRole: SystemRole;
  }) {
    const normalized = input.email.trim().toLowerCase();
    const exists = await prisma.user.findUnique({
      where: { email: normalized },
      select: { id: true },
    });
    if (exists) {
      throw new HttpError(409, 'Tài khoản này đã tồn tại');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    return prisma.user.create({
      data: {
        fullName: input.fullName.trim(),
        email: normalized,
        passwordHash,
        systemRole: input.systemRole,
      },
      select: publicUserSelect,
    });
  }

  async updateUser(
    actorId: string,
    userId: string,
    input: { fullName?: string; systemRole?: SystemRole; isActive?: boolean },
  ) {
    if (actorId === userId && (input.isActive === false || input.systemRole === 'staff')) {
      throw new HttpError(400, 'Không thể tự khóa hoặc hạ quyền tài khoản của chính mình');
    }
    const updated = await prisma.user.update({
      where: { id: userId },
      data: input,
      select: publicUserSelect,
    });
    if (input.isActive === false) {
      disconnectUserSockets(userId);
    }
    return updated;
  }
}
