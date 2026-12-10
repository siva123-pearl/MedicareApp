import { Router, type Response } from 'express';
import db, { getHospitalSettings } from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createNotification } from '../services/notificationService.ts';
import { computeBillTotals, generateCode, STANDARD_TIME_SLOTS } from '../utils/helpers.ts';

const router = Router();
router.use(authenticate);

// List appointments scoped strictly to the caller's role
router.get('/', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const status = String(req.query.status || '').trim();
  const date = String(req.query.date || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  let sql = `
    SELECT
      a.*,
      p.patient_code, p.gender, p.blood_group, p.date_of_birth, p.allergies, p.medical_notes,
      pu.name as patient_name, pu.email as patient_email, pu.phone as patient_phone,
      d.doctor_code, d.specialization, d.consultation_fee,
      du.name as doctor_name, du.email as doctor_email,
      dep.name as department_name,
      b.id as bill_id, b.bill_code, b.total_amount as bill_total_amount, b.paid_amount as bill_paid_amount, b.payment_status as bill_payment_status, b.payment_reference as bill_payment_reference
    FROM appointments a
    JOIN patients p ON a.patient_id = p.id
    JOIN users pu ON p.user_id = pu.id
    JOIN doctors d ON a.doctor_id = d.id
    JOIN users du ON d.user_id = du.id
    JOIN departments dep ON a.department_id = dep.id
    LEFT JOIN bills b ON b.appointment_id = a.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (user.role === 'patient') {
    const pat = db.prepare('SELECT id FROM patients WHERE user_id = ?').get(user.id) as
      | { id: number }
      | undefined;
    if (!pat) {
      res.json({ appointments: [] });
      return;
    }
    sql += ' AND a.patient_id = ?';
    params.push(pat.id);
  } else if (user.role === 'doctor') {
    const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(user.id) as
      | { id: number }
      | undefined;
    if (!doc) {
      res.json({ appointments: [] });
      return;
    }
    sql += ' AND a.doctor_id = ?';
    params.push(doc.id);
  }

  if (status && status !== 'All') {
    sql += ' AND a.status = ?';
    params.push(status);
  }
  if (date) {
    sql += ' AND a.appointment_date = ?';
    params.push(date);
  }
  if (search) {
    sql +=
      ' AND (LOWER(a.appointment_code) LIKE ? OR LOWER(pu.name) LIKE ? OR LOWER(du.name) LIKE ? OR LOWER(dep.name) LIKE ? OR LOWER(a.reason) LIKE ?)';
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat, pat);
  }

  sql += ' ORDER BY a.appointment_date DESC, a.time_slot ASC';
  const appointments = db.prepare(sql).all(...params);
  res.json({ appointments });
});

// Book a new appointment (Patient, Receptionist, or Admin)
router.post(
  '/',
  requireRole('patient', 'receptionist', 'admin'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { patient_id, doctor_id, department_id, appointment_date, time_slot, reason } =
        req.body ?? {};

      let resolvedPatientId = Number(patient_id);
      if (user.role === 'patient') {
        const pat = db.prepare('SELECT id FROM patients WHERE user_id = ?').get(user.id) as
          | { id: number }
          | undefined;
        if (!pat) {
          res.status(400).json({ error: 'Patient profile not found.' });
          return;
        }
        resolvedPatientId = pat.id;
      }

      if (!resolvedPatientId || !doctor_id || !appointment_date || !time_slot || !reason) {
        res.status(400).json({
          error: 'Patient, doctor, appointment date, time slot, and reason are required.',
        });
        return;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(appointment_date))) {
        res.status(400).json({ error: 'Appointment date must be in YYYY-MM-DD format.' });
        return;
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      if (String(appointment_date) < todayStr) {
        res.status(400).json({ error: 'Appointment date cannot be in the past.' });
        return;
      }

      if (!STANDARD_TIME_SLOTS.includes(String(time_slot))) {
        res.status(400).json({ error: 'Invalid appointment time slot selected.' });
        return;
      }

      const doctor = db
        .prepare(
          `SELECT d.id, d.department_id, d.availability_status, d.consultation_fee, u.id as doctor_user_id, u.name as doctor_name, u.email as doctor_email, u.is_active
           FROM doctors d
           JOIN users u ON d.user_id = u.id
           WHERE d.id = ?`
        )
        .get(Number(doctor_id)) as
        | {
            id: number;
            department_id: number;
            availability_status: string;
            consultation_fee: number;
            doctor_user_id: number;
            doctor_name: string;
            doctor_email: string;
            is_active: number;
          }
        | undefined;

      if (!doctor || !doctor.is_active) {
        res.status(404).json({ error: 'Selected doctor is not active or does not exist.' });
        return;
      }

      if (doctor.availability_status === 'On Leave' || doctor.availability_status === 'Unavailable') {
        res.status(400).json({ error: `${doctor.doctor_name} is currently ${doctor.availability_status}.` });
        return;
      }

      const patient = db
        .prepare(
          `SELECT p.id, p.patient_code, u.id as patient_user_id, u.name as patient_name, u.email as patient_email
           FROM patients p
           JOIN users u ON p.user_id = u.id
           WHERE p.id = ?`
        )
        .get(resolvedPatientId) as
        | {
            id: number;
            patient_code: string;
            patient_user_id: number;
            patient_name: string;
            patient_email: string;
          }
        | undefined;

      if (!patient) {
        res.status(404).json({ error: 'Selected patient record not found.' });
        return;
      }

      // Duplicate active appointment prevention check
      const duplicate = db
        .prepare(
          "SELECT id FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed')"
        )
        .get(doctor.id, String(appointment_date), String(time_slot));

      if (duplicate) {
        res.status(409).json({
          error: 'This doctor already has an active appointment at the selected date and time slot.',
        });
        return;
      }

      const resolvedDeptId = Number(department_id) || doctor.department_id;
      const code = generateCode('APT-2026', 'appointments', 'appointment_code');
      const deposit = Math.max(0, Number(req.body?.deposit_amount || 0));
      const paymentMethod = String(req.body?.payment_method || 'UPI').trim();
      const paymentReference = String(req.body?.payment_reference || '').trim();
      const requestedBankId = req.body?.bank_account_id ? Number(req.body.bank_account_id) : null;
      const initialStatus = user.role === 'receptionist' || user.role === 'admin' ? 'Confirmed' : (deposit > 0 ? 'Confirmed' : 'Pending');

      let billResult: any = null;
      let newAppointmentId: number | null = null;

      db.transaction(() => {
        const result = db
          .prepare(
            `INSERT INTO appointments (
              appointment_code, patient_id, doctor_id, department_id,
              appointment_date, time_slot, reason, status, created_by_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            patient.id,
            doctor.id,
            resolvedDeptId,
            String(appointment_date),
            String(time_slot),
            String(reason).trim(),
            initialStatus,
            user.id
          );

        newAppointmentId = result.lastInsertRowid as number;

        if (deposit > 0) {
          const settings = getHospitalSettings();
          const docFee = Math.max(0, Number(doctor.consultation_fee) || 0);
          const defaultTax = Number(settings.default_tax_rate ?? 5);

          const totals = computeBillTotals({
            consultation_charge: docFee,
            treatment_charge: 0,
            medicine_charge: 0,
            lab_charge: 0,
            service_charge: 0,
            discount: 0,
            tax_rate: defaultTax,
            paid_amount: deposit,
          });

          const billCode = generateCode('INV-2026', 'bills', 'bill_code');
          const selectedBank = requestedBankId
            ? (db.prepare('SELECT id FROM hospital_bank_accounts WHERE id = ? AND is_active = 1').get(requestedBankId) as { id: number } | undefined)
            : undefined;
          const firstBank = selectedBank || (db.prepare('SELECT id FROM hospital_bank_accounts WHERE is_active = 1 ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined);

          const refSuffix = paymentReference ? ` (Ref: ${paymentReference})` : '';
          billResult = db
            .prepare(
              `INSERT INTO bills (
                bill_code, patient_id, appointment_id,
                consultation_charge, treatment_charge, medicine_charge, lab_charge, service_charge,
                subtotal, discount, tax_rate, tax_amount, total_amount, paid_amount,
                payment_method, payment_status, payment_reference, bank_account_id, notes, issued_by_user_id
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              billCode,
              patient.id,
              newAppointmentId,
              totals.consultation_charge,
              totals.treatment_charge,
              totals.medicine_charge,
              totals.lab_charge,
              totals.service_charge,
              totals.subtotal,
              totals.discount,
              totals.tax_rate,
              totals.tax_amount,
              totals.total_amount,
              totals.paid_amount,
              paymentMethod,
              totals.payment_status,
              paymentReference,
              firstBank?.id || null,
              `Advance deposit of ₹${deposit} paid via ${paymentMethod}${refSuffix}.`,
              user.id
            );
        }
      })();

      const created = db
        .prepare(
          `SELECT a.*, p.patient_code, pu.name as patient_name, d.doctor_code, du.name as doctor_name, dep.name as department_name,
                  b.id as bill_id, b.bill_code, b.total_amount as bill_total_amount, b.paid_amount as bill_paid_amount, b.payment_status as bill_payment_status, b.payment_reference as bill_payment_reference
           FROM appointments a
           JOIN patients p ON a.patient_id = p.id
           JOIN users pu ON p.user_id = pu.id
           JOIN doctors d ON a.doctor_id = d.id
           JOIN users du ON d.user_id = du.id
           JOIN departments dep ON a.department_id = dep.id
           LEFT JOIN bills b ON b.appointment_id = a.id
           WHERE a.id = ?`
        )
        .get(newAppointmentId);

      const sym = getHospitalSettings().currency_symbol || '₹';
      const refText = paymentReference ? ` [Ref: ${paymentReference}]` : '';
      const paymentMsg = deposit > 0 ? ` (Advance Deposit of ${sym}${deposit} paid via ${paymentMethod}${refText})` : '';

      await createNotification({
        userId: patient.patient_user_id,
        targetRole: 'patient',
        title: `Appointment ${initialStatus}: ${code}`,
        message: `Your appointment with ${doctor.doctor_name} on ${appointment_date} at ${time_slot} is ${initialStatus}.${paymentMsg}`,
        category: 'appointment',
        emailTo: patient.patient_email,
      });

      await createNotification({
        userId: doctor.doctor_user_id,
        targetRole: 'doctor',
        title: `New Appointment (${initialStatus}): ${code}`,
        message: `${patient.patient_name} (${patient.patient_code}) booked ${appointment_date} at ${time_slot}: ${String(reason).trim()}.${paymentMsg}`,
        category: 'appointment',
        emailTo: doctor.doctor_email,
      });

      res.status(201).json({ appointment: created });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed')) {
        res.status(409).json({
          error: 'This time slot was just booked by another patient. Please select another slot.',
        });
        return;
      }
      console.error('Create appointment error:', err);
      res.status(500).json({ error: 'Failed to schedule appointment.' });
    }
  }
);

// Update appointment status, clinical notes, or prescription with role enforcement
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const appointmentId = Number(req.params.id);
    const user = req.user!;

    const existing = db
      .prepare(
        `SELECT a.*, p.user_id as patient_user_id, pu.name as patient_name, pu.email as patient_email,
                d.user_id as doctor_user_id, du.name as doctor_name
         FROM appointments a
         JOIN patients p ON a.patient_id = p.id
         JOIN users pu ON p.user_id = pu.id
         JOIN doctors d ON a.doctor_id = d.id
         JOIN users du ON d.user_id = du.id
         WHERE a.id = ?`
      )
      .get(appointmentId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    const { status, clinical_notes, prescription } = req.body ?? {};
    const validStatuses = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];
    if (status && !validStatuses.includes(String(status))) {
      res.status(400).json({ error: 'Invalid appointment status.' });
      return;
    }

    if (user.role === 'patient') {
      if (existing.patient_user_id !== user.id) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (status !== 'Cancelled') {
        res.status(403).json({ error: 'Patients may only cancel eligible appointments.' });
        return;
      }
      if (existing.status === 'Completed' || existing.status === 'Cancelled') {
        res.status(400).json({ error: `Cannot cancel an appointment that is already ${existing.status}.` });
        return;
      }
    } else if (user.role === 'doctor') {
      if (existing.doctor_user_id !== user.id) {
        res.status(403).json({ error: 'Doctors may only update their own assigned appointments.' });
        return;
      }
    } else if (user.role === 'receptionist') {
      if (clinical_notes !== undefined || prescription !== undefined) {
        res.status(403).json({ error: 'Clinical notes and prescriptions are restricted to physicians.' });
        return;
      }
    }

    const nextStatus = status ? String(status) : String(existing.status);
    const nextNotes =
      clinical_notes !== undefined && (user.role === 'doctor' || user.role === 'admin')
        ? String(clinical_notes).trim()
        : String(existing.clinical_notes || '');
    const nextPrescription =
      prescription !== undefined && (user.role === 'doctor' || user.role === 'admin')
        ? String(prescription).trim()
        : String(existing.prescription || '');

    db.prepare(
      `UPDATE appointments SET
        status = ?,
        clinical_notes = ?,
        prescription = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, nextNotes, nextPrescription, appointmentId);

    if (status && status !== existing.status) {
      await createNotification({
        userId: Number(existing.patient_user_id),
        targetRole: 'patient',
        title: `Appointment ${nextStatus}: ${existing.appointment_code}`,
        message: `Your appointment with ${existing.doctor_name} on ${existing.appointment_date} (${existing.time_slot}) is now ${nextStatus}.`,
        category: 'appointment',
        emailTo: String(existing.patient_email),
      });
    }

    const updated = db
      .prepare(
        `SELECT a.*, p.patient_code, pu.name as patient_name, d.doctor_code, du.name as doctor_name, dep.name as department_name
         FROM appointments a
         JOIN patients p ON a.patient_id = p.id
         JOIN users pu ON p.user_id = pu.id
         JOIN doctors d ON a.doctor_id = d.id
         JOIN users du ON d.user_id = du.id
         JOIN departments dep ON a.department_id = dep.id
         WHERE a.id = ?`
      )
      .get(appointmentId);

    res.json({ appointment: updated });
  } catch (err) {
    console.error('Update appointment error:', err);
    res.status(500).json({ error: 'Failed to update appointment.' });
  }
});

export default router;
