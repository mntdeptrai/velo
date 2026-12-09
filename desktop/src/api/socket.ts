import { io, type Socket } from 'socket.io-client';
import { getAuthToken, isUsingFallbackBackend } from './client';

const PRIMARY_SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000').replace(
  /\/+$/,
  '',
);
const FALLBACK_SOCKET_URL = (import.meta.env.VITE_FALLBACK_SOCKET_URL || '')
  .trim()
  .replace(/\/+$/, '');

let activeSocketUrl =
  isUsingFallbackBackend() && FALLBACK_SOCKET_URL ? FALLBACK_SOCKET_URL : PRIMARY_SOCKET_URL;
let socket: Socket | null = null;

export function connectSocket(): Socket {
  if (socket?.connected) return socket;
  if (socket) {
    socket.disconnect();
  }

  if (isUsingFallbackBackend() && FALLBACK_SOCKET_URL) {
    activeSocketUrl = FALLBACK_SOCKET_URL;
  }

  let consecutiveErrors = 0;
  const instance = io(activeSocketUrl, {
    auth: { token: getAuthToken() },
    transports: ['websocket', 'polling'],
    autoConnect: true,
  });

  instance.on('connect', () => {
    consecutiveErrors = 0;
  });

  instance.on('connect_error', (err) => {
    const msg = err?.message ?? '';
    if (msg.includes('xác thực') || msg.includes('Token')) return;
    consecutiveErrors += 1;
    if (
      consecutiveErrors >= 2 &&
      FALLBACK_SOCKET_URL &&
      activeSocketUrl !== FALLBACK_SOCKET_URL
    ) {
      activeSocketUrl = FALLBACK_SOCKET_URL;
      consecutiveErrors = 0;
      (instance.io as unknown as { uri: string }).uri = FALLBACK_SOCKET_URL;
      instance.disconnect();
      instance.connect();
    }
  });

  socket = instance;
  return instance;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
