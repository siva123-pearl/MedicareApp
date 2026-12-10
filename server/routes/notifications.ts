import { Router, type Response } from 'express';
import db from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createNotification } from '../services/notificationService.ts';

const router = Router();
router.use(authenticate);

// Fetch notifications for logged-in user (direct or broadcast to their role / all)
router.get('/', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const notifications = db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ?
          OR (user_id IS NULL AND (target_role = 'all' OR target_role = ?))
       ORDER BY created_at DESC, id DESC
       LIMIT 60`
    )
    .all(user.id, user.role);

  const unreadCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM notifications
         WHERE is_read = 0 AND (user_id = ? OR (user_id IS NULL AND (target_role = 'all' OR target_role = ?)))`
      )
      .get(user.id, user.role) as { cnt: number }
  ).cnt;

  res.json({ notifications, unreadCount });
});

// Mark single notification read
router.patch('/:id/read', (req: AuthenticatedRequest, res: Response) => {
  const notifId = Number(req.params.id);
  const user = req.user!;
  db.prepare(
    `UPDATE notifications SET is_read = 1
     WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND (target_role = 'all' OR target_role = ?)))`
  ).run(notifId, user.id, user.role);

  res.json({ success: true });
});

// Mark all notifications read
router.post('/mark-all-read', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  db.prepare(
    `UPDATE notifications SET is_read = 1
     WHERE user_id = ? OR (user_id IS NULL AND (target_role = 'all' OR target_role = ?))`
  ).run(user.id, user.role);

  res.json({ success: true });
});

// Admin hospital-wide or role-targeted announcement
router.post(
  '/announce',
  requireRole('admin'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { title, message, targetRole } = req.body ?? {};
    const cleanTitle = String(title || '').trim();
    const cleanMessage = String(message || '').trim();

    if (!cleanTitle || !cleanMessage) {
      res.status(400).json({ error: 'Announcement title and message are required.' });
      return;
    }

    const validTargets = ['all', 'admin', 'doctor', 'receptionist', 'patient'];
    const role = validTargets.includes(String(targetRole))
      ? (String(targetRole) as 'all' | 'admin' | 'doctor' | 'receptionist' | 'patient')
      : 'all';

    await createNotification({
      userId: null,
      targetRole: role,
      title: cleanTitle,
      message: cleanMessage,
      category: 'announcement',
    });

    res.status(201).json({ success: true });
  }
);

export default router;
