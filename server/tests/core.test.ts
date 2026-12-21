import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { computeProjectProgress } from '../src/services/progress.js';
import { buildAnalyticsOverview } from '../src/services/analytics.service.js';
import {
  classifyDeadlineWindow,
  cleanupExpiredAttachments,
  isProjectStale,
  runEveningCheckin,
  runMorningDigest,
} from '../src/jobs/reminder.job.js';
import { isVietnamSunday } from '../src/services/daily-report.service.js';
import { canModifySharedItem } from '../src/services/shared-folder.service.js';
import { rewriteLatestManifest } from '../src/services/release.service.js';
import { formatTicketCode } from '../src/services/ticket.service.js';
import {
  decryptMessageContent,
  encryptMessageContent,
  isEncryptedContent,
} from '../src/lib/crypto.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { createRateLimiter } from '../src/middleware/rate-limit.js';
import { createApp } from '../src/app.js';

describe('computeProjectProgress', () => {
  it('returns 0 when project has no tasks', () => {
    expect(computeProjectProgress([])).toBe(0);
  });

  it('computes weighted average using estimateHours and treats done as 100%', () => {
    const progress = computeProjectProgress([
      { estimateHours: 10, progressPercent: 50, status: 'done' },
      { estimateHours: 10, progressPercent: 20, status: 'in_progress' },
    ]);
    expect(progress).toBe(60);
  });

  it('falls back to unweighted average when all estimateHours are 0', () => {
    const progress = computeProjectProgress([
      { estimateHours: 0, progressPercent: 0, status: 'done' },
      { estimateHours: 0, progressPercent: 50, status: 'in_progress' },
    ]);
    expect(progress).toBe(75);
  });
});

describe('classifyDeadlineWindow', () => {
  const now = new Date('2026-12-09T09:00:00.000Z');

  it('classifies overdue, 2h, 24h, and outside windows accurately', () => {
    expect(classifyDeadlineWindow(new Date('2026-12-09T08:59:00.000Z'), now)).toBe('overdue');
    expect(classifyDeadlineWindow(new Date('2026-12-09T10:30:00.000Z'), now)).toBe('2h');
    expect(classifyDeadlineWindow(new Date('2026-12-10T05:00:00.000Z'), now)).toBe('24h');
    expect(classifyDeadlineWindow(new Date('2026-12-12T09:00:00.000Z'), now)).toBeNull();
  });
});

describe('isProjectStale', () => {
  const now = new Date('2026-12-09T09:00:00.000Z');

  it('flags projects inactive for 7 days or more', () => {
    expect(isProjectStale(new Date('2026-12-02T10:00:00.000Z'), now)).toBe(false);
    expect(isProjectStale(new Date('2026-12-02T09:00:00.000Z'), now)).toBe(true);
    expect(isProjectStale(new Date('2026-12-01T09:00:00.000Z'), now)).toBe(true);
  });
});

describe('Sunday work-reminder skip', () => {
  it('detects Sunday in Vietnam time (UTC+7) and skips morning/evening reminders', async () => {
    expect(isVietnamSunday(new Date('2026-12-19T16:59:59.000Z'))).toBe(false);
    expect(isVietnamSunday(new Date('2026-12-19T17:00:00.000Z'))).toBe(true);
    expect(isVietnamSunday(new Date('2026-12-20T10:00:00.000Z'))).toBe(true);
    expect(isVietnamSunday(new Date('2026-12-20T16:59:59.000Z'))).toBe(true);
    expect(isVietnamSunday(new Date('2026-12-20T17:00:00.000Z'))).toBe(false);

    const sundayVn = new Date('2026-12-20T10:00:00.000Z');
    await expect(runMorningDigest(sundayVn)).resolves.toBeUndefined();
    await expect(runEveningCheckin(sundayVn)).resolves.toBeUndefined();
  });
});

describe('HTTP boundary checks', () => {
  const app = createApp();

  it('returns 200 on /health and 401 on protected routes without token', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ ok: true });
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-frame-options']).toBe('DENY');
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    const projects = await request(app).get('/api/projects');
    expect(projects.status).toBe(401);

    const attachment = await request(app).get('/api/conversations/conv-1/attachments/file.png');
    expect(attachment.status).toBe(401);

    const staticUpload = await request(app).get('/uploads/file.png');
    expect(staticUpload.status).toBe(404);

    const analytics = await request(app).get('/api/analytics/overview');
    expect(analytics.status).toBe(401);

    const changePwd = await request(app)
      .post('/api/auth/change-password')
      .send({ currentPassword: 'old', newPassword: 'newpassword' });
    expect(changePwd.status).toBe(401);

    const latestRelease = await request(app).get('/api/releases/latest.json');
    expect(latestRelease.status).toBe(204);

    const sharedFolders = await request(app).get('/api/shared-folders');
    expect(sharedFolders.status).toBe(401);

    const sharedFiles = await request(app).get('/api/shared-files');
    expect(sharedFiles.status).toBe(401);
  });
});

describe('canModifySharedItem', () => {
  it('allows boss or item owner and denies other staff', () => {
    const boss = { id: 'b1', fullName: 'Boss', email: 'b@local', systemRole: 'boss' as const };
    const owner = { id: 's1', fullName: 'Owner', email: 's1@local', systemRole: 'staff' as const };
    const other = { id: 's2', fullName: 'Other', email: 's2@local', systemRole: 'staff' as const };

    expect(canModifySharedItem(boss, owner.id)).toBe(true);
    expect(canModifySharedItem(owner, owner.id)).toBe(true);
    expect(canModifySharedItem(other, owner.id)).toBe(false);
  });
});

describe('buildAnalyticsOverview', () => {
  it('computes completed, incomplete, overdue counts and deduplicates multi-role assignees', () => {
    const now = new Date('2026-12-09T10:00:00.000Z');
    const overview = buildAnalyticsOverview(
      [
        { id: 'u1', fullName: 'An', email: 'an', systemRole: 'staff' },
        { id: 'u2', fullName: 'Binh', email: 'binh', systemRole: 'staff' },
      ],
      [
        { id: 'p1', currentStage: 'implementation', deadline: new Date('2026-12-08T00:00:00.000Z') },
        { id: 'p2', currentStage: 'completed', deadline: null },
      ],
      [
        {
          id: 't1',
          status: 'done',
          deadline: new Date('2026-12-08T00:00:00.000Z'),
          assignees: [{ userId: 'u1' }, { userId: 'u1' }],
        },
        {
          id: 't2',
          status: 'in_progress',
          deadline: new Date('2026-12-08T12:00:00.000Z'),
          assignees: [{ userId: 'u1' }],
        },
        {
          id: 't3',
          status: 'todo',
          deadline: new Date('2026-12-12T12:00:00.000Z'),
          assignees: [{ userId: 'u2' }],
        },
      ],
      now,
    );

    expect(overview.summary).toEqual({
      totalProjects: 2,
      overdueProjects: 1,
      dueSoonProjects: 0,
      completedProjects: 1,
      totalTasks: 3,
      completedTasks: 1,
      incompleteTasks: 2,
      overdueTasks: 1,
      completionRate: 33,
    });

    expect(overview.memberStats[0]).toMatchObject({
      userId: 'u1',
      totalTasks: 2,
      completedTasks: 1,
      incompleteTasks: 1,
      overdueTasks: 1,
      completionRate: 50,
    });
    expect(overview.memberStats[1]).toMatchObject({
      userId: 'u2',
      totalTasks: 1,
      completedTasks: 0,
      incompleteTasks: 1,
      overdueTasks: 0,
      completionRate: 0,
    });
  });
});

describe('errorHandler mapping', () => {
  const createMockRes = () => {
    const res = {
      statusCode: 0,
      payload: null as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: unknown) {
        this.payload = body;
        return this;
      },
    };
    return res;
  };

  it('maps Prisma known errors, Multer errors, and masks 500 errors', () => {
    const req = {} as Request;
    const next = (() => {}) as NextFunction;
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res404 = createMockRes();
    errorHandler(
      new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '6' }),
      req,
      res404 as unknown as Response,
      next,
    );
    expect(res404.statusCode).toBe(404);

    const res409 = createMockRes();
    errorHandler(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: '6' }),
      req,
      res409 as unknown as Response,
      next,
    );
    expect(res409.statusCode).toBe(409);

    const res400 = createMockRes();
    errorHandler(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: '6' }),
      req,
      res400 as unknown as Response,
      next,
    );
    expect(res400.statusCode).toBe(400);

    const res413 = createMockRes();
    errorHandler(
      new multer.MulterError('LIMIT_FILE_SIZE'),
      req,
      res413 as unknown as Response,
      next,
    );
    expect(res413.statusCode).toBe(413);

    const res500 = createMockRes();
    errorHandler(new Error('sensitive db string'), req, res500 as unknown as Response, next);
    expect(res500.statusCode).toBe(500);
    expect(res500.payload).toEqual({ error: 'Internal server error' });

    consoleSpy.mockRestore();
  });
});

describe('cleanupExpiredAttachments', () => {
  it('deletes files older than TTL and keeps fresh files', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'velo-ttl-'));
    try {
      const oldFile = path.join(tmpDir, 'old.txt');
      const freshFile = path.join(tmpDir, 'fresh.txt');
      await fs.writeFile(oldFile, 'old');
      await fs.writeFile(freshFile, 'fresh');

      const now = new Date('2026-12-09T10:00:00.000Z');
      const expiredTime = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
      await fs.utimes(oldFile, expiredTime, expiredTime);

      const removed = await cleanupExpiredAttachments(tmpDir, 30, now);
      expect(removed).toBe(1);

      const remaining = await fs.readdir(tmpDir);
      expect(remaining).toEqual(['fresh.txt']);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('createRateLimiter', () => {
  it('blocks requests exceeding max within window with 429', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Too many requests',
    });
    const req = { ip: '1.2.3.4', socket: { remoteAddress: '1.2.3.4' } } as Request;
    let nextCount = 0;
    const next = () => {
      nextCount += 1;
    };
    const res = {
      statusCode: 200,
      body: null as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        this.body = payload;
        return this;
      },
    };

    limiter(req, res as unknown as Response, next);
    limiter(req, res as unknown as Response, next);
    limiter(req, res as unknown as Response, next);

    expect(nextCount).toBe(2);
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({ error: 'Too many requests' });
  });
});

describe('rewriteLatestManifest', () => {
  it('rewrites platform download URLs to backend asset proxy URLs', () => {
    const manifest = rewriteLatestManifest(
      {
        version: '0.1.3',
        platforms: {
          'windows-x86_64': {
            signature: 'sig-win',
            url: 'https://github.com/mntdeptrai/velo/releases/download/v0.1.3/Velo_0.1.3_x64-setup.nsis.zip',
          },
        },
      },
      [{ id: 998877, name: 'Velo_0.1.3_x64-setup.nsis.zip' }],
      'https://api.velo.example.com/',
    );
    expect(manifest.platforms['windows-x86_64'].url).toBe(
      'https://api.velo.example.com/api/releases/assets/998877',
    );
  });
});

describe('support tickets and daily report analytics', () => {
  it('formats sequential ticket codes and aggregates daily report and ticket metrics', () => {
    expect(formatTicketCode(1)).toBe('TK-001');
    expect(formatTicketCode(42)).toBe('TK-042');

    const now = new Date('2026-12-18T04:00:00.000Z');
    const overview = buildAnalyticsOverview(
      [
        { id: 'boss-1', fullName: 'Boss', email: 'boss@local', systemRole: 'boss' },
        { id: 'staff-1', fullName: 'Minh', email: 'minh@local', systemRole: 'staff' },
        { id: 'staff-2', fullName: 'Quang', email: 'quang@local', systemRole: 'staff' },
      ],
      [],
      [],
      now,
      {
        currentUserId: 'boss-1',
        isBoss: true,
        dailyReports: [
          { userId: 'staff-1', reportDate: '2026-12-18' },
          { userId: 'staff-1', reportDate: '2026-12-17' },
        ],
        tickets: [
          { status: 'open', deadline: new Date('2026-12-17T00:00:00.000Z') },
          { status: 'in_progress', deadline: new Date('2026-12-20T00:00:00.000Z') },
          { status: 'closed', deadline: new Date('2026-12-16T00:00:00.000Z') },
        ],
      },
    );

    expect(overview.dailyReports.todayDate).toBe('2026-12-18');
    expect(overview.dailyReports.teamToday?.submittedCount).toBe(1);
    expect(overview.dailyReports.teamToday?.totalStaff).toBe(2);
    expect(overview.dailyReports.teamToday?.missingStaff.map((s) => s.id)).toEqual(['staff-2']);
    expect(overview.dailyReports.teamLast7Days).toHaveLength(7);
    expect(overview.dailyReports.memberReportDates.find((m) => m.userId === 'staff-1')?.dates).toEqual([
      '2026-12-17',
      '2026-12-18',
    ]);
    expect(overview.tickets).toEqual({
      total: 3,
      open: 1,
      inProgress: 1,
      closed: 1,
      overdue: 1,
    });
  });
});

describe('message AES-256-GCM encryption', () => {
  it('encrypts with random IV, decrypts UTF-8 Vietnamese text, preserves legacy plaintext, and rejects tampered ciphertext', () => {
    const secret = 'test-message-encryption-key-32-chars-min';
    const plain = 'Chào anh Giang, báo giá dự án RFID đã xong 100% 🚀';

    const c1 = encryptMessageContent(plain, secret);
    const c2 = encryptMessageContent(plain, secret);

    expect(isEncryptedContent(c1)).toBe(true);
    expect(c1).not.toBe(plain);
    expect(c1).not.toBe(c2);
    expect(decryptMessageContent(c1, secret)).toBe(plain);
    expect(decryptMessageContent(c2, secret)).toBe(plain);

    expect(decryptMessageContent('tin nhắn cũ chưa mã hóa', secret)).toBe(
      'tin nhắn cũ chưa mã hóa',
    );

    const tampered = `${c1.slice(0, -2)}AA`;
    expect(decryptMessageContent(tampered, secret)).toBe('[Không thể giải mã tin nhắn]');
  });
});
