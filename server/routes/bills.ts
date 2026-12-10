import { Router, type Response } from 'express';
import db, { getHospitalSettings } from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createNotification } from '../services/notificationService.ts';
import { streamInvoicePdf, type InvoicePdfData } from '../services/pdfService.ts';
import { computeBillTotals, generateCode, maskAccountNumber } from '../utils/helpers.ts';

const router = Router();
router.use(authenticate);

// List bills scoped by role
router.get('/', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  if (user.role === 'doctor') {
    res.status(403).json({ error: 'Billing records are restricted to Patients, Receptionists, and Administrators.' });
    return;
  }

  let sql = `
    SELECT
      b.*,
      p.patient_code,
      pu.name as patient_name, pu.email as patient_email, pu.phone as patient_phone,
      a.appointment_code, a.appointment_date,
      ba.bank_name, ba.account_number as raw_account_number, ba.upi_id
    FROM bills b
    JOIN patients p ON b.patient_id = p.id
    JOIN users pu ON p.user_id = pu.id
    LEFT JOIN appointments a ON b.appointment_id = a.id
    LEFT JOIN hospital_bank_accounts ba ON b.bank_account_id = ba.id
    WHERE 1=1
  `;
  const params: unknown[] = [];

  if (user.role === 'patient') {
    const pat = db.prepare('SELECT id FROM patients WHERE user_id = ?').get(user.id) as
      | { id: number }
      | undefined;
    if (!pat) {
      res.json({ bills: [] });
      return;
    }
    sql += ' AND b.patient_id = ?';
    params.push(pat.id);
  }

  if (status && status !== 'All') {
    sql += ' AND b.payment_status = ?';
    params.push(status);
  }

  if (search) {
    sql +=
      ' AND (LOWER(b.bill_code) LIKE ? OR LOWER(pu.name) LIKE ? OR LOWER(p.patient_code) LIKE ?)';
    const pat = `%${search}%`;
    params.push(pat, pat, pat);
  }

  sql += ' ORDER BY b.created_at DESC';
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  const bills = rows.map((row) => {
    const { raw_account_number, ...rest } = row;
    return {
      ...rest,
      masked_account_number: raw_account_number
        ? maskAccountNumber(String(raw_account_number))
        : null,
    };
  });

  res.json({ bills });
});

// Create bill (Admin & Receptionist)
router.post(
  '/',
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        patient_id,
        appointment_id,
        consultation_charge,
        treatment_charge,
        medicine_charge,
        lab_charge,
        service_charge,
        discount,
        tax_rate,
        paid_amount,
        payment_method,
        bank_account_id,
        payment_reference,
        notes,
      } = req.body ?? {};

      if (!patient_id) {
        res.status(400).json({ error: 'Patient selection is required to create a bill.' });
        return;
      }

      const patient = db
        .prepare(
          'SELECT p.id, p.patient_code, u.id as patient_user_id, u.name as patient_name, u.email as patient_email FROM patients p JOIN users u ON p.user_id = u.id WHERE p.id = ?'
        )
        .get(Number(patient_id)) as
        | {
            id: number;
            patient_code: string;
            patient_user_id: number;
            patient_name: string;
            patient_email: string;
          }
        | undefined;

      if (!patient) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }

      const settings = getHospitalSettings();
      const defaultTax = Number(settings.default_tax_rate ?? 5);

      const totals = computeBillTotals({
        consultation_charge: Number(consultation_charge || 0),
        treatment_charge: Number(treatment_charge || 0),
        medicine_charge: Number(medicine_charge || 0),
        lab_charge: Number(lab_charge || 0),
        service_charge: Number(service_charge || 0),
        discount: Number(discount || 0),
        tax_rate: tax_rate !== undefined ? Number(tax_rate) : defaultTax,
        paid_amount: Number(paid_amount || 0),
      });

      const billCode = generateCode('INV-2026', 'bills', 'bill_code');
      const result = db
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
          appointment_id ? Number(appointment_id) : null,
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
          String(payment_method || 'Bank Transfer').trim(),
          totals.payment_status,
          String(payment_reference || '').trim(),
          bank_account_id ? Number(bank_account_id) : null,
          String(notes || '').trim(),
          req.user!.id
        );

      const sym = settings.currency_symbol || '₹';
      await createNotification({
        userId: patient.patient_user_id,
        targetRole: 'patient',
        title: `New Invoice Issued: ${billCode}`,
        message: `An invoice of ${sym}${totals.total_amount.toFixed(2)} (${totals.payment_status}) has been issued to your account.`,
        category: 'billing',
        emailTo: patient.patient_email,
      });

      const created = db.prepare('SELECT * FROM bills WHERE id = ?').get(result.lastInsertRowid);
      res.status(201).json({ bill: created });
    } catch (err) {
      console.error('Create bill error:', err);
      res.status(500).json({ error: 'Failed to generate bill.' });
    }
  }
);

// Update payment / bill adjustments (Admin & Receptionist)
router.patch(
  '/:id',
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const billId = Number(req.params.id);
      const existing = db
        .prepare(
          `SELECT b.*, p.user_id as patient_user_id, u.email as patient_email
           FROM bills b
           JOIN patients p ON b.patient_id = p.id
           JOIN users u ON p.user_id = u.id
           WHERE b.id = ?`
        )
        .get(billId) as Record<string, unknown> | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Bill record not found.' });
        return;
      }

      const {
        consultation_charge,
        treatment_charge,
        medicine_charge,
        lab_charge,
        service_charge,
        discount,
        tax_rate,
        paid_amount,
        payment_method,
        bank_account_id,
        notes,
      } = req.body ?? {};

      const totals = computeBillTotals({
        consultation_charge:
          consultation_charge !== undefined
            ? Number(consultation_charge)
            : Number(existing.consultation_charge),
        treatment_charge:
          treatment_charge !== undefined
            ? Number(treatment_charge)
            : Number(existing.treatment_charge),
        medicine_charge:
          medicine_charge !== undefined
            ? Number(medicine_charge)
            : Number(existing.medicine_charge),
        lab_charge:
          lab_charge !== undefined ? Number(lab_charge) : Number(existing.lab_charge),
        service_charge:
          service_charge !== undefined
            ? Number(service_charge)
            : Number(existing.service_charge),
        discount: discount !== undefined ? Number(discount) : Number(existing.discount),
        tax_rate: tax_rate !== undefined ? Number(tax_rate) : Number(existing.tax_rate),
        paid_amount:
          paid_amount !== undefined ? Number(paid_amount) : Number(existing.paid_amount),
      });

      db.prepare(
        `UPDATE bills SET
          consultation_charge = ?,
          treatment_charge = ?,
          medicine_charge = ?,
          lab_charge = ?,
          service_charge = ?,
          subtotal = ?,
          discount = ?,
          tax_rate = ?,
          tax_amount = ?,
          total_amount = ?,
          paid_amount = ?,
          payment_method = ?,
          payment_status = ?,
          bank_account_id = ?,
          notes = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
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
        payment_method !== undefined ? String(payment_method) : String(existing.payment_method),
        totals.payment_status,
        bank_account_id !== undefined
          ? bank_account_id
            ? Number(bank_account_id)
            : null
          : existing.bank_account_id,
        notes !== undefined ? String(notes) : String(existing.notes || ''),
        billId
      );

      if (totals.payment_status !== existing.payment_status || paid_amount !== undefined) {
        const settings = getHospitalSettings();
        const sym = settings.currency_symbol || '₹';
        await createNotification({
          userId: Number(existing.patient_user_id),
          targetRole: 'patient',
          title: `Payment Update: ${existing.bill_code}`,
          message: `Invoice ${existing.bill_code} status is now ${totals.payment_status} (${sym}${totals.paid_amount.toFixed(2)} of ${sym}${totals.total_amount.toFixed(2)} paid).`,
          category: 'billing',
          emailTo: String(existing.patient_email),
        });
      }

      const updated = db.prepare('SELECT * FROM bills WHERE id = ?').get(billId);
      res.json({ bill: updated });
    } catch (err) {
      console.error('Update bill error:', err);
      res.status(500).json({ error: 'Failed to update bill.' });
    }
  }
);

// Client / Patient or Staff payment submission for an invoice (unlocks Confirmed appointment step)
router.post(
  '/:id/pay',
  requireRole('patient', 'receptionist', 'admin'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const billId = Number(req.params.id);
      const user = req.user!;

      const existing = db
        .prepare(
          `SELECT b.*, p.user_id as patient_user_id, pu.name as patient_name, pu.email as patient_email
           FROM bills b
           JOIN patients p ON b.patient_id = p.id
           JOIN users pu ON p.user_id = pu.id
           WHERE b.id = ?`
        )
        .get(billId) as Record<string, unknown> | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }

      if (user.role === 'patient' && Number(existing.patient_user_id) !== user.id) {
        res.status(403).json({ error: 'You may only submit payments for your own invoices.' });
        return;
      }

      const amount = Math.max(0, Number(req.body?.amount || 0));
      const paymentMethod = String(req.body?.payment_method || 'UPI').trim();
      const paymentReference = String(req.body?.payment_reference || '').trim();
      const bankAccountId = req.body?.bank_account_id
        ? Number(req.body.bank_account_id)
        : (existing.bank_account_id ? Number(existing.bank_account_id) : null);

      if (amount <= 0) {
        res.status(400).json({ error: 'Payment amount must be greater than zero.' });
        return;
      }
      if (paymentMethod !== 'Cash' && !paymentReference) {
        res.status(400).json({ error: 'Transaction / UTR reference number is required.' });
        return;
      }

      const totalAmount = Number(existing.total_amount);
      const prevPaid = Number(existing.paid_amount);
      const newPaid = Math.min(totalAmount, Math.round((prevPaid + amount) * 100) / 100);
      const paymentStatus = newPaid >= totalAmount && totalAmount > 0 ? 'Paid' : 'Partially Paid';

      const prevNotes = String(existing.notes || '').trim();
      const refTag = paymentReference ? ` [Ref: ${paymentReference}]` : '';
      const entryNote = `Payment of ₹${amount.toFixed(2)} received via ${paymentMethod}${refTag}.`;
      const combinedNotes = prevNotes ? `${prevNotes}\n${entryNote}` : entryNote;

      db.transaction(() => {
        db.prepare(
          `UPDATE bills SET
            paid_amount = ?,
            payment_method = ?,
            payment_status = ?,
            payment_reference = ?,
            bank_account_id = COALESCE(?, bank_account_id),
            notes = ?,
            updated_at = datetime('now')
           WHERE id = ?`
        ).run(newPaid, paymentMethod, paymentStatus, paymentReference, bankAccountId, combinedNotes, billId);

        if (existing.appointment_id) {
          db.prepare(
            `UPDATE appointments
             SET status = CASE WHEN status = 'Pending' THEN 'Confirmed' ELSE status END,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(Number(existing.appointment_id));
        }
      })();

      const settings = getHospitalSettings();
      const sym = settings.currency_symbol || '₹';
      await createNotification({
        userId: Number(existing.patient_user_id),
        targetRole: 'patient',
        title: `Payment Received: ${existing.bill_code}`,
        message: `Your payment of ${sym}${amount.toFixed(2)} via ${paymentMethod}${refTag} was recorded. Status: ${paymentStatus}.`,
        category: 'billing',
        emailTo: String(existing.patient_email),
      });

      const updated = db
        .prepare(
          `SELECT b.*, ba.bank_name, ba.account_number as raw_account_number, ba.upi_id
           FROM bills b
           LEFT JOIN hospital_bank_accounts ba ON b.bank_account_id = ba.id
           WHERE b.id = ?`
        )
        .get(billId);
      res.json({ bill: updated });
    } catch (err) {
      console.error('Client bill payment error:', err);
      res.status(500).json({ error: 'Failed to process payment.' });
    }
  }
);

// Generate & download PDF invoice via PDFKit
router.get('/:id/invoice', (req: AuthenticatedRequest, res: Response) => {
  const billId = Number(req.params.id);
  const user = req.user!;

  if (user.role === 'doctor') {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const bill = db
    .prepare(
      `SELECT
        b.*,
        p.user_id as patient_user_id, p.patient_code, p.address as patient_address,
        pu.name as patient_name, pu.email as patient_email, pu.phone as patient_phone,
        a.appointment_code, a.appointment_date,
        du.name as doctor_name,
        dep.name as department_name,
        ba.bank_name, ba.account_holder, ba.account_number, ba.routing_or_ifsc, ba.upi_id
      FROM bills b
      JOIN patients p ON b.patient_id = p.id
      JOIN users pu ON p.user_id = pu.id
      LEFT JOIN appointments a ON b.appointment_id = a.id
      LEFT JOIN doctors d ON a.doctor_id = d.id
      LEFT JOIN users du ON d.user_id = du.id
      LEFT JOIN departments dep ON a.department_id = dep.id
      LEFT JOIN hospital_bank_accounts ba ON b.bank_account_id = ba.id
      WHERE b.id = ?`
    )
    .get(billId) as (InvoicePdfData & { patient_user_id: number }) | undefined;

  if (!bill) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }

  if (user.role === 'patient' && bill.patient_user_id !== user.id) {
    res.status(403).json({ error: 'You may only download your own invoices.' });
    return;
  }

  const settings = getHospitalSettings();
  streamInvoicePdf(res, {
    ...bill,
    hospital_name: settings.hospital_name || 'MediCare General Hospital',
    hospital_address: settings.hospital_address || '',
    hospital_phone: settings.hospital_phone || '',
    hospital_email: settings.hospital_email || '',
    currency_symbol: settings.currency_symbol || '₹',
  });
});

export default router;
