import 'dotenv/config';

const jwtSecret = process.env.JWT_SECRET;
if (process.env.NODE_ENV !== 'test' && !jwtSecret) {
  throw new Error('JWT_SECRET environment variable is required');
}
if (process.env.NODE_ENV === 'production' && (!jwtSecret || jwtSecret.length < 32)) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

export const env = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: jwtSecret || 'velo-test-jwt-secret',
  messageEncryptionKey: process.env.MESSAGE_ENCRYPTION_KEY || '',
  corsOrigin:
    process.env.CORS_ORIGIN ||
    'http://localhost:1420,http://tauri.localhost,https://tauri.localhost,tauri://localhost',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:4000',
  attachmentTtlDays: Number(process.env.ATTACHMENT_TTL_DAYS || 30),
  githubReleaseRepo: process.env.GITHUB_RELEASE_REPO || 'mntdeptrai/velo',
  githubReleaseToken: process.env.GITHUB_RELEASE_TOKEN || '',
  redisUrl: process.env.REDIS_URL || '',
};
