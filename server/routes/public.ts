import { Router, type Response } from 'express';
import db, { getHospitalSettings } from '../config/db.ts';
import { STANDARD_TIME_SLOTS } from '../utils/helpers.ts';

const router = Router();

// Public non-PII hospital overview, departments, and physician catalog
router.get('/hospital', (_req, res: Response) => {
  const settings = getHospitalSettings();
  const adminCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as {
      cnt: number;
    }
  ).cnt;

  const departments = db
    .prepare(
      `SELECT d.id, d.code, d.name, d.description, d.head_doctor_name, d.floor_wing,
        (SELECT COUNT(*) FROM doctors doc JOIN users u ON doc.user_id = u.id WHERE doc.department_id = d.id AND u.is_active = 1) as doctor_count
       FROM departments d
       WHERE d.is_active = 1
       ORDER BY d.name ASC`
    )
    .all();

  const doctors = db
    .prepare(
      `SELECT
        d.id, d.doctor_code, d.department_id, d.specialization, d.qualification,
        d.experience_years, d.consultation_fee, d.availability_status, d.available_days,
        u.name, dep.name as department_name, dep.floor_wing
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       JOIN departments dep ON d.department_id = dep.id
       WHERE u.is_active = 1 AND dep.is_active = 1
       ORDER BY u.name ASC`
    )
    .all();

  const bankAccounts = db
    .prepare(
      `SELECT id, account_code, bank_name, account_holder, account_number, branch_name, routing_or_ifsc, upi_id, account_type, is_active
       FROM hospital_bank_accounts
       WHERE is_active = 1
       ORDER BY id ASC`
    )
    .all();

  res.json({
    needsAdminSetup: adminCount === 0,
    passcodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    hospitalSettings: {
      hospital_name: settings.hospital_name || 'siva Hospital',
      hospital_tagline: settings.hospital_tagline || '',
      hospital_address: settings.hospital_address || '',
      hospital_phone: settings.hospital_phone || '',
      hospital_email: settings.hospital_email || '',
      currency_symbol: settings.currency_symbol || '₹',
      announcement_banner: settings.announcement_banner || '',
      default_tax_rate: settings.default_tax_rate || '5',
    },
    departments,
    doctors,
    bankAccounts,
  });
});

// Public live slot availability for a physician (returns only slot string + boolean available, zero PII)
router.get('/doctors/:id/slots', (req, res: Response) => {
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
    available:
      !bookedSet.has(slot) &&
      doctor.availability_status !== 'On Leave' &&
      doctor.availability_status !== 'Unavailable',
  }));

  res.json({ doctor_id: doctorId, date, slots });
});

export default router;
