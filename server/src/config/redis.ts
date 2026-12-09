import { Redis } from 'ioredis';
import { env } from './env.js';

const client: Redis | null =
  env.redisUrl && process.env.NODE_ENV !== 'test'
    ? new Redis(env.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      })
    : null;

if (client) {
  client.on('error', () => {});
  void client.connect().catch(() => {});
}

export function isRedisReady(): boolean {
  return client?.status === 'ready';
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!client) return null;
  try {
    const raw = await client.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  if (!client) return;
  try {
    await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
  }
}

export async function cacheInvalidatePrefix(prefix: string): Promise<void> {
  if (!client) return;
  try {
    let cursor = '0';
    do {
      const [nextCursor, keys] = await client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        await client.unlink(...keys);
      }
    } while (cursor !== '0');
  } catch {
  }
}
