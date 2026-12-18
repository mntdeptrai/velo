import crypto from 'node:crypto';
import { env } from '../config/env.js';

const PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';

function deriveKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

function getActiveSecret(customSecret?: string): string {
  return customSecret || env.messageEncryptionKey || env.jwtSecret;
}

export function isEncryptedContent(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function encryptMessageContent(plain: string, customSecret?: string): string {
  if (isEncryptedContent(plain)) return plain;
  const key = deriveKey(getActiveSecret(customSecret));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptMessageContent(stored: string, customSecret?: string): string {
  if (!isEncryptedContent(stored)) return stored;
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return '[Tin nhắn mã hóa không hợp lệ]';
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveKey(getActiveSecret(customSecret));
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '[Không thể giải mã tin nhắn]';
  }
}

export function decryptMessageRecord<
  T extends { content: string; replyTo?: { content: string } | null },
>(msg: T): T {
  return {
    ...msg,
    content: decryptMessageContent(msg.content),
    ...(msg.replyTo
      ? {
          replyTo: {
            ...msg.replyTo,
            content: decryptMessageContent(msg.replyTo.content),
          },
        }
      : {}),
  };
}
