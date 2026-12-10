import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import db from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { generateCode, isValidEmail } from '../utils/helpers.ts';

const router = Router();
router.use(authenticate);
router.use(requireRole('admin'));

// List receptionists
router.get('/receptionists', (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT id, user_code, name, email, phone, is_active, created_at
       FROM users
       WHERE role = 'receptionist'
       ORDER BY name ASC`
    )
    .all();
  res.json({ receptionists: rows });
});

// Create receptionist
router.post('/receptionists', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, email, password, phone } = req.body ?? {};
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanName || !isValidEmail(cleanEmail) || cleanPassword.length < 8) {
      res.status(400).json({
        error: 'Receptionist name, valid email, and password (8+ characters) are required.',
      });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const userCode = generateCode('USR-REC', 'users', 'user_code');
    const result = db
      .prepare(
        `INSERT INTO users (user_code, name, email, password_hash, role, phone, is_active)
         VALUES (?, ?, ?, ?, 'receptionist', ?, 1)`
      )
      .run(userCode, cleanName, cleanEmail, passwordHash, String(phone || '').trim());

    const created = db
      .prepare('SELECT id, user_code, name, email, phone, role, is_active, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid);

    res.status(201).json({ receptionist: created });
  } catch (err) {
    console.error('Create receptionist error:', err);
    res.status(500).json({ error: 'Failed to create receptionist.' });
  }
});

// Toggle active status or update user details / reset password
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetId = Number(req.params.id);
    const target = db
      .prepare('SELECT id, name, phone, role, is_active FROM users WHERE id = ?')
      .get(targetId) as
      | { id: number; name: string; phone: string; role: string; is_active: number }
      | undefined;

    if (!target) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const { name, phone, is_active, newPassword } = req.body ?? {};

    if (is_active !== undefined && target.id === req.user!.id && !is_active) {
      res.status(400).json({ error: 'Administrators cannot deactivate their own active account.' });
      return;
    }

    if (newPassword !== undefined && String(newPassword).length > 0) {
      if (String(newPassword).length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const hash = await bcrypt.hash(String(newPassword), 10);
      db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
        hash,
        targetId
      );
    }

    db.prepare(
      `UPDATE users SET
        name = ?,
        phone = ?,
        is_active = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name !== undefined ? String(name).trim() : target.name,
      phone !== undefined ? String(phone).trim() : target.phone,
      is_active !== undefined ? (is_active ? 1 : 0) : target.is_active,
      targetId
    );

    const updated = db
      .prepare('SELECT id, user_code, name, email, phone, role, is_active, created_at FROM users WHERE id = ?')
      .get(targetId);

    res.json({ user: updated });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Failed to update user account.' });
  }
});

export default router;
