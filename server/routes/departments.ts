import { Router, type Response } from 'express';
import db from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { generateCode } from '../utils/helpers.ts';

const router = Router();
router.use(authenticate);

// List hospital departments with active doctor count
router.get('/', (req: AuthenticatedRequest, res: Response) => {
  const onlyActive = req.user?.role !== 'admin';
  const rows = db
    .prepare(
      `SELECT d.*,
        (SELECT COUNT(*) FROM doctors doc JOIN users u ON doc.user_id = u.id WHERE doc.department_id = d.id AND u.is_active = 1) as doctor_count
       FROM departments d
       ${onlyActive ? 'WHERE d.is_active = 1' : ''}
       ORDER BY d.name ASC`
    )
    .all();
  res.json({ departments: rows });
});

// Create department (Admin only)
router.post('/', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const { name, description, head_doctor_name, floor_wing } = req.body ?? {};
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    res.status(400).json({ error: 'Department name is required.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM departments WHERE LOWER(name) = LOWER(?)').get(cleanName);
  if (existing) {
    res.status(409).json({ error: 'A department with this name already exists.' });
    return;
  }

  const code = generateCode('DEPT', 'departments', 'code');
  const result = db
    .prepare(
      `INSERT INTO departments (code, name, description, head_doctor_name, floor_wing, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    )
    .run(
      code,
      cleanName,
      String(description || '').trim(),
      String(head_doctor_name || '').trim(),
      String(floor_wing || '').trim()
    );

  const created = db.prepare('SELECT * FROM departments WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ department: created });
});

// Update department (Admin only)
router.patch('/:id', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const deptId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM departments WHERE id = ?').get(deptId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }

  const { name, description, head_doctor_name, floor_wing, is_active } = req.body ?? {};
  const cleanName = name !== undefined ? String(name).trim() : String(existing.name);
  if (!cleanName) {
    res.status(400).json({ error: 'Department name cannot be empty.' });
    return;
  }

  db.prepare(
    `UPDATE departments SET
      name = ?,
      description = ?,
      head_doctor_name = ?,
      floor_wing = ?,
      is_active = ?
     WHERE id = ?`
  ).run(
    cleanName,
    description !== undefined ? String(description).trim() : existing.description,
    head_doctor_name !== undefined ? String(head_doctor_name).trim() : existing.head_doctor_name,
    floor_wing !== undefined ? String(floor_wing).trim() : existing.floor_wing,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    deptId
  );

  const updated = db.prepare('SELECT * FROM departments WHERE id = ?').get(deptId);
  res.json({ department: updated });
});

export default router;
