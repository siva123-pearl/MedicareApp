import { Router, type Response } from 'express';
import db from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';

const router = Router();
router.use(authenticate);

// Comprehensive analytics for Admin
router.get('/admin', requireRole('admin'), (_req: AuthenticatedRequest, res: Response) => {
  const totals = {
    totalPatients: (db.prepare('SELECT COUNT(*) as c FROM patients').get() as { c: number }).c,
    totalDoctors: (db.prepare('SELECT COUNT(*) as c FROM doctors').get() as { c: number }).c,
    totalReceptionists: (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'receptionist'").get() as { c: number }
    ).c,
    totalDepartments: (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c,
    totalAppointments: (db.prepare('SELECT COUNT(*) as c FROM appointments').get() as { c: number }).c,
    pendingAppointments: (
      db.prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'Pending'").get() as { c: number }
    ).c,
    confirmedAppointments: (
      db.prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'Confirmed'").get() as { c: number }
    ).c,
    completedAppointments: (
      db.prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'Completed'").get() as { c: number }
    ).c,
    cancelledAppointments: (
      db.prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'Cancelled'").get() as { c: number }
    ).c,
    totalRevenue: (
      db.prepare('SELECT COALESCE(SUM(paid_amount), 0) as s FROM bills').get() as { s: number }
    ).s,
    totalBilled: (
      db.prepare('SELECT COALESCE(SUM(total_amount), 0) as s FROM bills').get() as { s: number }
    ).s,
    unpaidBillsCount: (
      db.prepare("SELECT COUNT(*) as c FROM bills WHERE payment_status IN ('Unpaid', 'Partially Paid')").get() as {
        c: number;
      }
    ).c,
    outstandingBalance: (
      db
        .prepare("SELECT COALESCE(SUM(total_amount - paid_amount), 0) as s FROM bills WHERE payment_status != 'Paid'")
        .get() as { s: number }
    ).s,
  };

  const monthlyRevenue = db
    .prepare(
      `SELECT
        substr(created_at, 1, 7) as month,
        ROUND(SUM(total_amount), 2) as billed,
        ROUND(SUM(paid_amount), 2) as collected,
        COUNT(*) as invoice_count
       FROM bills
       GROUP BY substr(created_at, 1, 7)
       ORDER BY month ASC
       LIMIT 12`
    )
    .all();

  const departmentAppointments = db
    .prepare(
      `SELECT
        dep.name as department,
        COUNT(a.id) as total,
        SUM(CASE WHEN a.status = 'Completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN a.status IN ('Pending', 'Confirmed') THEN 1 ELSE 0 END) as active
       FROM departments dep
       LEFT JOIN appointments a ON a.department_id = dep.id
       GROUP BY dep.id, dep.name
       ORDER BY total DESC, dep.name ASC`
    )
    .all();

  const statusBreakdown = db
    .prepare(
      `SELECT status, COUNT(*) as count
       FROM appointments
       GROUP BY status`
    )
    .all();

  res.json({
    totals,
    monthlyRevenue,
    departmentAppointments,
    statusBreakdown,
  });
});

// Daily appointment & front-desk report for Receptionists & Admins
router.get(
  '/daily',
  requireRole('receptionist', 'admin'),
  (req: AuthenticatedRequest, res: Response) => {
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));

    const appointments = db
      .prepare(
        `SELECT a.*, p.patient_code, pu.name as patient_name, pu.phone as patient_phone,
                du.name as doctor_name, dep.name as department_name
         FROM appointments a
         JOIN patients p ON a.patient_id = p.id
         JOIN users pu ON p.user_id = pu.id
         JOIN doctors d ON a.doctor_id = d.id
         JOIN users du ON d.user_id = du.id
         JOIN departments dep ON a.department_id = dep.id
         WHERE a.appointment_date = ?
         ORDER BY a.time_slot ASC`
      )
      .all(date);

    const summary = {
      date,
      total: appointments.length,
      pending: appointments.filter((a: any) => a.status === 'Pending').length,
      confirmed: appointments.filter((a: any) => a.status === 'Confirmed').length,
      completed: appointments.filter((a: any) => a.status === 'Completed').length,
      cancelled: appointments.filter((a: any) => a.status === 'Cancelled').length,
      totalPatients: (db.prepare('SELECT COUNT(*) as c FROM patients').get() as { c: number }).c,
      unpaidBills: (
        db.prepare("SELECT COUNT(*) as c FROM bills WHERE payment_status != 'Paid'").get() as {
          c: number;
        }
      ).c,
    };

    res.json({ summary, appointments });
  }
);

export default router;
