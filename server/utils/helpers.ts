import db from '../config/db.ts';

export const STANDARD_TIME_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
];

export function generateCode(prefix: string, table: string, column: string): string {
  const row = db
    .prepare(`SELECT COUNT(*) as cnt FROM ${table}`)
    .get() as { cnt: number };
  let num = row.cnt + 1001;
  let candidate = `${prefix}-${num}`;
  const check = db.prepare(`SELECT 1 FROM ${table} WHERE ${column} = ?`);
  while (check.get(candidate)) {
    num += 1;
    candidate = `${prefix}-${num}`;
  }
  return candidate;
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = String(accountNumber || '').trim();
  if (clean.length <= 4) {
    return '••••';
  }
  const last4 = clean.slice(-4);
  return `•••• •••• ${last4}`;
}

export function maskRoutingNumber(routing: string): string {
  const clean = String(routing || '').trim();
  if (clean.length <= 4) {
    return '••••';
  }
  return `•••••${clean.slice(-4)}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function sanitizeMoney(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function computeBillTotals(params: {
  consultation_charge: number;
  treatment_charge: number;
  medicine_charge: number;
  lab_charge: number;
  service_charge: number;
  discount: number;
  tax_rate: number;
  paid_amount: number;
}) {
  const consultation = sanitizeMoney(params.consultation_charge);
  const treatment = sanitizeMoney(params.treatment_charge);
  const medicine = sanitizeMoney(params.medicine_charge);
  const lab = sanitizeMoney(params.lab_charge);
  const service = sanitizeMoney(params.service_charge);
  const subtotal = Math.round((consultation + treatment + medicine + lab + service) * 100) / 100;
  const discount = Math.min(sanitizeMoney(params.discount), subtotal);
  const taxable = Math.max(0, subtotal - discount);
  const taxRate = Math.min(Math.max(Number(params.tax_rate) || 0, 0), 50);
  const taxAmount = Math.round(taxable * (taxRate / 100) * 100) / 100;
  const totalAmount = Math.round((taxable + taxAmount) * 100) / 100;
  const paidAmount = Math.min(sanitizeMoney(params.paid_amount), totalAmount);

  let paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid' = 'Unpaid';
  if (totalAmount === 0 || paidAmount >= totalAmount) {
    paymentStatus = 'Paid';
  } else if (paidAmount > 0) {
    paymentStatus = 'Partially Paid';
  }

  return {
    consultation_charge: consultation,
    treatment_charge: treatment,
    medicine_charge: medicine,
    lab_charge: lab,
    service_charge: service,
    subtotal,
    discount,
    tax_rate: taxRate,
    tax_amount: taxAmount,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    payment_status: paymentStatus,
  };
}
