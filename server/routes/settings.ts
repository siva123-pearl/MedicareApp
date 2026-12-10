import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import db, { getHospitalSettings, seedSampleHospitalData } from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';

const router = Router();
router.use(authenticate);

// Get hospital settings
router.get('/', (_req: AuthenticatedRequest, res: Response) => {
  res.json({ settings: getHospitalSettings() });
});

// Update hospital settings (Admin only)
router.patch('/', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const allowedKeys = [
    'hospital_name',
    'hospital_tagline',
    'hospital_address',
    'hospital_phone',
    'hospital_email',
    'default_tax_rate',
    'currency_symbol',
    'announcement_banner',
  ];

  const updates = req.body ?? {};
  const stmt = db.prepare(
    "INSERT INTO hospital_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
  );

  db.transaction(() => {
    for (const key of allowedKeys) {
      if (updates[key] !== undefined) {
        stmt.run(key, String(updates[key]).trim());
      }
    }
  })();

  res.json({ settings: getHospitalSettings() });
});

// Populate sample clinical dataset on demand (Admin only)
router.post(
  '/seed-sample',
  requireRole('admin'),
  async (req: AuthenticatedRequest, res: Response) => {
    const staffPassword = String(req.body?.staffPassword || '').trim();
    if (staffPassword.length < 8) {
      res.status(400).json({
        error: 'Please enter a password (8+ characters) to assign to the sample staff and patient accounts.',
      });
      return;
    }
    const hash = await bcrypt.hash(staffPassword, 10);
    const result = seedSampleHospitalData(hash, req.user!.id);
    if (!result.seeded) {
      res.status(409).json({ error: result.message });
      return;
    }
    res.json(result);
  }
);

export default router;
