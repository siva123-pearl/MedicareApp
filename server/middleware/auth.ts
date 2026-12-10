import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import db from '../config/db.ts';

const runtimeJwtFallback = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : runtimeJwtFallback;
}

export type UserRole = 'admin' | 'doctor' | 'receptionist' | 'patient';

export interface AuthUser {
  id: number;
  user_code: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  is_active: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
    },
    getJwtSecret(),
    { expiresIn: '8h' }
  );
}

export function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret()) as unknown as {
      sub: number;
      role: UserRole;
    };
    const user = db
      .prepare(
        'SELECT id, user_code, name, email, role, phone, is_active FROM users WHERE id = ?'
      )
      .get(payload.sub) as AuthUser | undefined;

    if (!user) {
      res.status(401).json({ error: 'Account no longer exists.' });
      return;
    }
    if (!user.is_active) {
      res.status(403).json({ error: 'This account has been deactivated. Contact an administrator.' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
