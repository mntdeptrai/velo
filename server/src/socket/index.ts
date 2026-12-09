import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { setSocketServer } from './emitter.js';

export function attachSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  setSocketServer(io);

  const activeSocketsByUser = new Map<string, Set<string>>();

  const broadcastPresence = () => {
    io.emit('presence_update', {
      onlineUserIds: Array.from(activeSocketsByUser.keys()),
    });
  };

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) {
        next(new Error('Unauthorized'));
        return;
      }
      const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }) as {
        sub?: string;
      };
      if (!decoded.sub) {
        next(new Error('Invalid token'));
        return;
      }
      const user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: { id: true, fullName: true, systemRole: true, isActive: true },
      });
      if (!user || !user.isActive) {
        next(new Error('Account inactive'));
        return;
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.data.user as { id: string; fullName: string; systemRole: 'boss' | 'staff' };

    const set = activeSocketsByUser.get(user.id) ?? new Set<string>();
    set.add(socket.id);
    activeSocketsByUser.set(user.id, set);

    socket.on('typing_start', (payload: { conversationId?: string }) => {
      if (
        typeof payload?.conversationId !== 'string' ||
        !socket.rooms.has(`conversation:${payload.conversationId}`)
      ) {
        return;
      }
      socket.to(`conversation:${payload.conversationId}`).emit('typing_start', {
        conversationId: payload.conversationId,
        userName: user.fullName,
      });
    });

    socket.on('typing_stop', (payload: { conversationId?: string }) => {
      if (
        typeof payload?.conversationId !== 'string' ||
        !socket.rooms.has(`conversation:${payload.conversationId}`)
      ) {
        return;
      }
      socket.to(`conversation:${payload.conversationId}`).emit('typing_stop', {
        conversationId: payload.conversationId,
        userName: user.fullName,
      });
    });

    socket.on('disconnect', () => {
      const current = activeSocketsByUser.get(user.id);
      if (current) {
        current.delete(socket.id);
        if (current.size === 0) {
          activeSocketsByUser.delete(user.id);
          void prisma.user.update({
            where: { id: user.id },
            data: { lastSeenAt: new Date() },
          });
        }
      }
      broadcastPresence();
    });

    await socket.join(`user:${user.id}`);

    const [memberships, conversations] = await Promise.all([
      user.systemRole === 'boss'
        ? prisma.project.findMany({ select: { id: true }, take: 500 })
        : prisma.projectMember.findMany({
            where: { userId: user.id },
            select: { projectId: true },
          }),
      user.systemRole === 'boss'
        ? prisma.conversation.findMany({
            where: {
              OR: [{ type: 'project' }, { participants: { some: { userId: user.id } } }],
            },
            select: { id: true },
            take: 500,
          })
        : prisma.conversationParticipant.findMany({
            where: { userId: user.id },
            select: { conversationId: true },
          }),
    ]);

    for (const item of memberships) {
      const projectId = 'projectId' in item ? item.projectId : item.id;
      await socket.join(`project:${projectId}`);
    }
    for (const item of conversations) {
      const conversationId = 'conversationId' in item ? item.conversationId : item.id;
      await socket.join(`conversation:${conversationId}`);
    }

    if (socket.connected) {
      broadcastPresence();
    }
  });

  return io;
}
