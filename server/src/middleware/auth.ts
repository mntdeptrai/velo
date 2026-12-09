import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { SystemRole } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  systemRole: SystemRole;
}

export interface AuthenticatedRequest extends Request {
  user: AuthUser;
}

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new HttpError(401, 'Unauthorized');
    }
    const token = header.slice(7);
    const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }) as {
      sub?: string;
    };
    if (!decoded.sub) {
      throw new HttpError(401, 'Invalid token');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, fullName: true, email: true, systemRole: true, isActive: true },
    });
    if (!user || !user.isActive) {
      throw new HttpError(401, 'Account inactive or not found');
    }

    (req as AuthenticatedRequest).user = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      systemRole: user.systemRole,
    };
    next();
  } catch (err) {
    if (err instanceof HttpError) {
      next(err);
      return;
    }
    next(new HttpError(401, 'Invalid or expired token'));
  }
}

export function requireBoss(req: Request, _res: Response, next: NextFunction): void {
  const user = (req as AuthenticatedRequest).user;
  if (user?.systemRole !== 'boss') {
    next(new HttpError(403, 'Chỉ Boss / Admin mới có quyền thực hiện thao tác này'));
    return;
  }
  next();
}
