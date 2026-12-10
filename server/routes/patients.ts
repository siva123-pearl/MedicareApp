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

// List patients scoped strictly by caller role
router.get('/', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const search = String(req.query.search || '').trim().toLowerCase();

  let baseSql = `
    SELECT DISTINCT
      p.*,
      u.name, u.email, u.phone, u.is_active
    FROM patients p
    JOIN users u ON p.user_id = u.id
  `;
  const params: unknown[] = [];

  if (user.role === 'patient') {
    baseSql += ' WHERE p.user_id = ?';
    params.push(user.id);
  } else if (user.role === 'doctor') {
    const doc = db
      .prepare('SELECT id FROM doctors WHERE user_id = ?')
      .get(user.id) as { id: number } | undefined;
    if (!doc) {
      res.json({ patients: [] });
      return;
    }
    baseSql += `
      JOIN appointments a ON a.patient_id = p.id
      WHERE a.doctor_id = ?
    `;
    params.push(doc.id);
  } else {
    baseSql += ' WHERE 1=1';
  }

  if (search) {
    baseSql +=
      ' AND (LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(p.patient_code) LIKE ? OR LOWER(u.phone) LIKE ?)';
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat);
  }

  baseSql += ' ORDER BY p.created_at DESC';
  const patients = db.prepare(baseSql).all(...params);
  res.json({ patients });
});

// Get single patient record with authorization checks
router.get('/:id', (req: AuthenticatedRequest, res: Response) => {
  const patientId = Number(req.params.id);
  const user = req.user!;

  const patient = db
    .prepare(
      `SELECT p.*, u.name, u.email, u.phone, u.is_active
       FROM patients p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`
    )
    .get(patientId) as Record<string, unknown> | undefined;

  if (!patient) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  if (user.role === 'patient' && patient.user_id !== user.id) {
    res.status(403).json({ error: 'Access denied to another patient record.' });
    return;
  }

  if (user.role === 'doctor') {
    const doc = db
      .prepare('SELECT id FROM doctors WHERE user_id = ?')
      .get(user.id) as { id: number } | undefined;
    const assigned = doc
      ? db
          .prepare('SELECT 1 FROM appointments WHERE doctor_id = ? AND patient_id = ? LIMIT 1')
          .get(doc.id, patientId)
      : null;
    if (!assigned) {
      res.status(403).json({ error: 'Patient is not assigned to your clinical schedule.' });
      return;
    }
  }

  const appointments = db
    .prepare(
      `SELECT a.*, dep.name as department_name, du.name as doctor_name
       FROM appointments a
       JOIN doctors doc ON a.doctor_id = doc.id
       JOIN users du ON doc.user_id = du.id
       JOIN departments dep ON a.department_id = dep.id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot DESC`
    )
    .all(patientId);

  res.json({ patient, appointments });
});

// Register a new patient (Admin or Receptionist)
router.post('/', requireRole('admin', 'receptionist'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      date_of_birth,
      gender,
      blood_group,
      address,
      emergency_contact_name,
      emergency_contact_phone,
      allergies,
      medical_notes,
    } = req.body ?? {};

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanName || !isValidEmail(cleanEmail) || cleanPassword.length < 8) {
      res.status(400).json({
        error: 'Patient full name, valid email, and temporary password (8+ characters) are required.',
      });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const userCode = generateCode('USR-PAT', 'users', 'user_code');
    const patientCode = generateCode('PAT-2026', 'patients', 'patient_code');

    const patientId = db.transaction(() => {
      const uRes = db
        .prepare(
          `INSERT INTO users (user_code, name, email, password_hash, role, phone, is_active)
           VALUES (?, ?, ?, ?, 'patient', ?, 1)`
        )
        .run(userCode, cleanName, cleanEmail, passwordHash, String(phone || '').trim());

      const pRes = db
        .prepare(
          `INSERT INTO patients (
            user_id, patient_code, date_of_birth, gender, blood_group, address,
            emergency_contact_name, emergency_contact_phone, allergies, medical_notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          uRes.lastInsertRowid,
          patientCode,
          String(date_of_birth || '').trim(),
          String(gender || 'Prefer not to say').trim(),
          String(blood_group || '').trim(),
          String(address || '').trim(),
          String(emergency_contact_name || '').trim(),
          String(emergency_contact_phone || '').trim(),
          String(allergies || '').trim(),
          String(medical_notes || '').trim()
        );
      return pRes.lastInsertRowid as number;
    })();

    const created = db
      .prepare(
        `SELECT p.*, u.name, u.email, u.phone, u.is_active
         FROM patients p
         JOIN users u ON p.user_id = u.id
         WHERE p.id = ?`
      )
      .get(patientId);

    res.status(201).json({ patient: created });
  } catch (err) {
    console.error('Register patient error:', err);
    res.status(500).json({ error: 'Failed to register patient.' });
  }
});

// Update patient record (Admin, Receptionist, or assigned Doctor for clinical notes)
router.patch('/:id', requireRole('admin', 'receptionist', 'doctor'), (req: AuthenticatedRequest, res: Response) => {
  const patientId = Number(req.params.id);
  const existing = db
    .prepare(
      `SELECT p.*, u.name, u.phone, u.is_active
       FROM patients p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`
    )
    .get(patientId) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  const user = req.user!;
  if (user.role === 'doctor') {
    const doc = db
      .prepare('SELECT id FROM doctors WHERE user_id = ?')
      .get(user.id) as { id: number } | undefined;
    const assigned = doc
      ? db
          .prepare('SELECT 1 FROM appointments WHERE doctor_id = ? AND patient_id = ? LIMIT 1')
          .get(doc.id, patientId)
      : null;
    if (!assigned) {
      res.status(403).json({ error: 'You can only update clinical notes for assigned patients.' });
      return;
    }

    const { allergies, medical_notes } = req.body ?? {};
    db.prepare(
      `UPDATE patients SET
        allergies = COALESCE(?, allergies),
        medical_notes = COALESCE(?, medical_notes),
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      allergies !== undefined ? String(allergies).trim() : null,
      medical_notes !== undefined ? String(medical_notes).trim() : null,
      patientId
    );
  } else {
    const {
      name,
      phone,
      date_of_birth,
      gender,
      blood_group,
      address,
      emergency_contact_name,
      emergency_contact_phone,
      allergies,
      medical_notes,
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
        name !== undefined ? String(name).trim() : existing.name,
        phone !== undefined ? String(phone).trim() : existing.phone,
        is_active !== undefined && user.role === 'admin' ? (is_active ? 1 : 0) : existing.is_active,
        existing.user_id
      );

      db.prepare(
        `UPDATE patients SET
          date_of_birth = ?,
          gender = ?,
          blood_group = ?,
          address = ?,
          emergency_contact_name = ?,
          emergency_contact_phone = ?,
          allergies = ?,
          medical_notes = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        date_of_birth !== undefined ? String(date_of_birth).trim() : existing.date_of_birth,
        gender !== undefined ? String(gender).trim() : existing.gender,
        blood_group !== undefined ? String(blood_group).trim() : existing.blood_group,
        address !== undefined ? String(address).trim() : existing.address,
        emergency_contact_name !== undefined ? String(emergency_contact_name).trim() : existing.emergency_contact_name,
        emergency_contact_phone !== undefined ? String(emergency_contact_phone).trim() : existing.emergency_contact_phone,
        allergies !== undefined ? String(allergies).trim() : existing.allergies,
        medical_notes !== undefined ? String(medical_notes).trim() : existing.medical_notes,
        patientId
      );
    })();
  }

  const updated = db
    .prepare(
      `SELECT p.*, u.name, u.email, u.phone, u.is_active
       FROM patients p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`
    )
    .get(patientId);
  res.json({ patient: updated });
});

export default router;
