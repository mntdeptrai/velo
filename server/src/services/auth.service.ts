import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/auth.js';

export const publicUserSelect = {
  id: true,
  fullName: true,
  email: true,
  avatarUrl: true,
  systemRole: true,
  isActive: true,
  lastSeenAt: true,
  createdAt: true,
} as const;

export class AuthService {
  async login(identifier: string, password: string) {
    const normalized = identifier.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalized },
    });
    if (!user || !user.isActive) {
      throw new HttpError(401, 'Sai tài khoản hoặc mật khẩu');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'Sai tài khoản hoặc mật khẩu');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastSeenAt: new Date() },
    });

    const token = jwt.sign({ sub: user.id, role: user.systemRole }, env.jwtSecret, {
      expiresIn: '7d',
    });

    return {
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        avatarUrl: user.avatarUrl,
        systemRole: user.systemRole,
        isActive: user.isActive,
        lastSeenAt: new Date(),
        createdAt: user.createdAt,
      },
    };
  }

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });
    if (!user) throw new HttpError(404, 'User not found');
    return user;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true },
    });
    if (!user || !user.isActive) {
      throw new HttpError(404, 'Tài khoản không tồn tại');
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new HttpError(400, 'Mật khẩu hiện tại không đúng');
    }
    if (currentPassword === newPassword) {
      throw new HttpError(400, 'Mật khẩu mới phải khác mật khẩu hiện tại');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }
}
