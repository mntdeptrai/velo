import { prisma } from '../config/prisma.js';
import { emitToRoom } from '../socket/emitter.js';

export class NotificationService {
  listForUser(userId: string) {
    return prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(userId: string, notificationId: string) {
    await prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { isRead: true },
    });
    emitToRoom(`user:${userId}`, 'notification_read', { notificationId });
  }

  async markAllRead(userId: string) {
    await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    emitToRoom(`user:${userId}`, 'notifications_read_all', {});
  }
}
