import 'dotenv/config';

const jwtSecret = process.env.JWT_SECRET;
if (process.env.NODE_ENV !== 'test' && !jwtSecret) {
  throw new Error('JWT_SECRET environment variable is required');
}

export const env = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: jwtSecret || 'velo-test-jwt-secret',
  corsOrigin:
    process.env.CORS_ORIGIN ||
    'http://localhost:1420,http://tauri.localhost,https://tauri.localhost,tauri://localhost',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:4000',
  attachmentTtlDays: Number(process.env.ATTACHMENT_TTL_DAYS || 30),
};
