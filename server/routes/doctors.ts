import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import db from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { generateCode, isValidEmail, STANDARD_TIME_SLOTS } from '../utils/helpers.ts';

const router = Router();
router.use(authenticate);

// List doctors (Admins see all; patients/receptionists/doctors see active unless requested)
router.get('/', (req: AuthenticatedRequest, res: Response) => {
  const departmentId = req.query.department_id ? Number(req.query.department_id) : null;
  const search = String(req.query.search || '').trim().toLowerCase();
  const isAdmin = req.user?.role === 'admin';

  let sql = `
    SELECT
      d.id, d.user_id, d.doctor_code, d.department_id, d.specialization,
      d.qualification, d.experience_years, d.consultation_fee,
      d.availability_status, d.available_days, d.created_at,
      u.name, u.email, u.phone, u.is_active,
      dep.name as department_name, dep.floor_wing
    FROM doctors d
    JOIN users u ON d.user_id = u.id
    JOIN departments dep ON d.department_id = dep.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (!isAdmin) {
    sql += ' AND u.is_active = 1 AND dep.is_active = 1';
  }
  if (departmentId) {
    sql += ' AND d.department_id = ?';
    params.push(departmentId);
  }
  if (search) {
    sql +=
      ' AND (LOWER(u.name) LIKE ? OR LOWER(d.specialization) LIKE ? OR LOWER(dep.name) LIKE ? OR LOWER(d.doctor_code) LIKE ?)';
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  sql += ' ORDER BY u.name ASC';
  const doctors = db.prepare(sql).all(...params);
  res.json({ doctors });
});

// Check available slots for a doctor on a given date
router.get('/:id/slots', (req: AuthenticatedRequest, res: Response) => {
  const doctorId = Number(req.params.id);
  const date = String(req.query.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
    return;
  }

  const doctor = db
    .prepare(
      'SELECT d.id, d.availability_status, u.is_active FROM doctors d JOIN users u ON d.user_id = u.id WHERE d.id = ?'
    )
    .get(doctorId) as { id: number; availability_status: string; is_active: number } | undefined;

  if (!doctor || !doctor.is_active) {
    res.status(404).json({ error: 'Doctor not found or inactive.' });
    return;
  }

  const bookedRows = db
    .prepare(
      "SELECT time_slot FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND status IN ('Pending', 'Confirmed')"
    )
    .all(doctorId, date) as Array<{ time_slot: string }>;

  const bookedSet = new Set(bookedRows.map((r) => r.time_slot));
  const slots = STANDARD_TIME_SLOTS.map((slot) => ({
    time_slot: slot,
    available: !bookedSet.has(slot) && doctor.availability_status !== 'On Leave' && doctor.availability_status !== 'Unavailable',
  }));

  res.json({
    doctor_id: doctorId,
    date,
    availability_status: doctor.availability_status,
    slots,
  });
});

// Register new doctor (Admin only)
router.post('/', requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      department_id,
      specialization,
      qualification,
      experience_years,
      consultation_fee,
      availability_status,
      available_days,
    } = req.body ?? {};

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanName || !isValidEmail(cleanEmail) || cleanPassword.length < 8) {
      res.status(400).json({
        error: 'Doctor name, valid email, and password (8+ characters) are required.',
      });
      return;
    }

    if (!department_id || !specialization || !qualification) {
      res.status(400).json({
        error: 'Department, specialization, and qualification are required.',
      });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(Number(department_id));
    if (!dept) {
      res.status(400).json({ error: 'Selected department does not exist.' });
      return;
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const userCode = generateCode('USR-DOC', 'users', 'user_code');
    const doctorCode = generateCode('DOC', 'doctors', 'doctor_code');

    const doctorId = db.transaction(() => {
      const uRes = db
        .prepare(
          `INSERT INTO users (user_code, name, email, password_hash, role, phone, is_active)
           VALUES (?, ?, ?, ?, 'doctor', ?, 1)`
        )
        .run(userCode, cleanName, cleanEmail, passwordHash, String(phone || '').trim());

      const dRes = db
        .prepare(
          `INSERT INTO doctors (
            user_id, doctor_code, department_id, specialization, qualification,
            experience_years, consultation_fee, availability_status, available_days
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          uRes.lastInsertRowid,
          doctorCode,
          Number(department_id),
          String(specialization).trim(),
          String(qualification).trim(),
          Math.max(0, Number(experience_years) || 0),
          Math.max(0, Number(consultation_fee) || 0),
          availability_status || 'Available',
          String(available_days || 'Mon, Tue, Wed, Thu, Fri').trim()
        );
      return dRes.lastInsertRowid as number;
    })();

    const created = db
      .prepare(
        `SELECT d.*, u.name, u.email, u.phone, u.is_active, dep.name as department_name
         FROM doctors d
         JOIN users u ON d.user_id = u.id
         JOIN departments dep ON d.department_id = dep.id
         WHERE d.id = ?`
      )
      .get(doctorId);

    res.status(201).json({ doctor: created });
  } catch (err) {
    console.error('Create doctor error:', err);
    res.status(500).json({ error: 'Failed to register doctor.' });
  }
});

// Edit doctor details & active status (Admin only; or Doctor updating own availability_status)
router.patch('/:id', requireRole('admin', 'doctor'), (req: AuthenticatedRequest, res: Response) => {
  const doctorId = Number(req.params.id);
  const docRow = db
    .prepare(
      `SELECT d.*, u.name, u.email, u.phone, u.is_active
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       WHERE d.id = ?`
    )
    .get(doctorId) as Record<string, unknown> | undefined;

  if (!docRow) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }

  if (req.user!.role === 'doctor') {
    if (docRow.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Doctors may only update their own availability status.' });
      return;
    }
    const { availability_status } = req.body ?? {};
    if (availability_status) {
      db.prepare(
        "UPDATE doctors SET availability_status = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(String(availability_status), doctorId);
    }
    const updated = db
      .prepare(
        `SELECT d.*, u.name, u.email, u.phone, u.is_active, dep.name as department_name
         FROM doctors d
         JOIN users u ON d.user_id = u.id
         JOIN departments dep ON d.department_id = dep.id
         WHERE d.id = ?`
      )
      .get(doctorId);
    res.json({ doctor: updated });
    return;
  }

  const {
    name,
    phone,
    department_id,
    specialization,
    qualification,
    experience_years,
    consultation_fee,
    availability_status,
    available_days,
    is_active,
  } = req.body ?? {};

  db.transaction(() => {
    db.prepare(
      `UPDATE users SET
        name = ?,
        phone = ?,
        is_active = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name !== undefined ? String(name).trim() : docRow.name,
      phone !== undefined ? String(phone).trim() : docRow.phone,
      is_active !== undefined ? (is_active ? 1 : 0) : docRow.is_active,
      docRow.user_id
    );

    db.prepare(
      `UPDATE doctors SET
        department_id = ?,
        specialization = ?,
        qualification = ?,
        experience_years = ?,
        consultation_fee = ?,
        availability_status = ?,
        available_days = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      department_id !== undefined ? Number(department_id) : docRow.department_id,
      specialization !== undefined ? String(specialization).trim() : docRow.specialization,
      qualification !== undefined ? String(qualification).trim() : docRow.qualification,
      experience_years !== undefined ? Math.max(0, Number(experience_years)) : docRow.experience_years,
      consultation_fee !== undefined ? Math.max(0, Number(consultation_fee)) : docRow.consultation_fee,
      availability_status !== undefined ? String(availability_status) : docRow.availability_status,
      available_days !== undefined ? String(available_days).trim() : docRow.available_days,
      doctorId
    );
  })();

  const updated = db
    .prepare(
      `SELECT d.*, u.name, u.email, u.phone, u.is_active, dep.name as department_name
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       JOIN departments dep ON d.department_id = dep.id
       WHERE d.id = ?`
    )
    .get(doctorId);
  res.json({ doctor: updated });
});

export default router;
