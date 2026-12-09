import type { Server } from 'socket.io';

let ioInstance: Server | null = null;

export function setSocketServer(io: Server): void {
  ioInstance = io;
}

export function emitToRoom(room: string, event: string, payload: unknown): void {
  ioInstance?.to(room).emit(event, payload);
}

export function emitToAll(event: string, payload?: unknown): void {
  ioInstance?.emit(event, payload);
}

export function syncUserRoomMembership(userId: string, room: string, action: 'join' | 'leave'): void {
  if (!ioInstance) return;
  const roomSockets = ioInstance.sockets.adapter.rooms.get(`user:${userId}`);
  if (!roomSockets) return;
  for (const socketId of roomSockets) {
    const socket = ioInstance.sockets.sockets.get(socketId);
    if (!socket) continue;
    if (action === 'join') {
      void socket.join(room);
    } else {
      void socket.leave(room);
    }
  }
}

export function disconnectUserSockets(userId: string): void {
  if (!ioInstance) return;
  const roomSockets = ioInstance.sockets.adapter.rooms.get(`user:${userId}`);
  if (!roomSockets) return;
  for (const socketId of Array.from(roomSockets)) {
    const socket = ioInstance.sockets.sockets.get(socketId);
    socket?.disconnect(true);
  }
}
