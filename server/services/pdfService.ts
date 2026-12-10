import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import { maskAccountNumber } from '../utils/helpers.ts';

export interface InvoicePdfData {
  bill_code: string;
  created_at: string;
  payment_status: string;
  payment_method: string;
  consultation_charge: number;
  treatment_charge: number;
  medicine_charge: number;
  lab_charge: number;
  service_charge: number;
  subtotal: number;
  discount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  notes: string;
  patient_code: string;
  patient_name: string;
  patient_email: string;
  patient_phone: string;
  patient_address: string;
  appointment_code?: string | null;
  appointment_date?: string | null;
  doctor_name?: string | null;
  department_name?: string | null;
  bank_name?: string | null;
  account_holder?: string | null;
  account_number?: string | null;
  routing_or_ifsc?: string | null;
  upi_id?: string | null;
  hospital_name: string;
  hospital_address: string;
  hospital_phone: string;
  hospital_email: string;
  currency_symbol: string;
}

export function streamInvoicePdf(res: Response, data: InvoicePdfData): void {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  const rawSym = data.currency_symbol || '₹';
  const sym = rawSym === '₹' ? 'Rs. ' : rawSym;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="MediCare-Invoice-${data.bill_code}.pdf"`
  );

  doc.pipe(res);

  // Header brand emblem (vector medical cross)
  doc.save();
  doc.roundedRect(48, 48, 36, 36, 6).fill('#0284C7');
  doc.rect(63, 55, 6, 22).fill('#FFFFFF');
  doc.rect(55, 63, 22, 6).fill('#FFFFFF');
  doc.restore();

  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#0F172A')
    .text(data.hospital_name || 'MediCare General Hospital', 96, 48);
  doc
    .font('Helvetica')
    .fontSize(9.5)
    .fillColor('#475569')
    .text(data.hospital_address, 96, 72)
    .text(`Tel: ${data.hospital_phone}   |   Email: ${data.hospital_email}`, 96, 86);

  // Invoice metadata box (right aligned)
  doc
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor('#0284C7')
    .text('MEDICAL INVOICE', 360, 48, { align: 'right' });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#0F172A')
    .text(`Invoice No: ${data.bill_code}`, 360, 72, { align: 'right' })
    .text(`Issued: ${String(data.created_at).slice(0, 10)}`, 360, 86, { align: 'right' })
    .text(`Status: ${data.payment_status}`, 360, 100, { align: 'right' });

  doc.moveTo(48, 124).lineTo(547, 124).strokeColor('#CBD5E1').lineWidth(1).stroke();

  // Patient & Visit Info
  let y = 140;
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text('BILLED TO', 48, y);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text('VISIT & PAYMENT REFERENCE', 310, y);

  y += 16;
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#334155')
    .text(`${data.patient_name} (${data.patient_code})`, 48, y)
    .text(`Email: ${data.patient_email}`, 48, y + 14)
    .text(`Phone: ${data.patient_phone || 'Not provided'}`, 48, y + 28)
    .text(`Address: ${data.patient_address || 'On file'}`, 48, y + 42, { width: 240 });

  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#334155')
    .text(
      `Appointment: ${data.appointment_code ? `${data.appointment_code} (${data.appointment_date || ''})` : 'Direct Billing'}`,
      310,
      y
    )
    .text(`Physician: ${data.doctor_name || 'Clinical Team'}`, 310, y + 14)
    .text(`Department: ${data.department_name || 'General'}`, 310, y + 28)
    .text(`Method: ${data.payment_method}`, 310, y + 42);

  // Table Header
  y = 230;
  doc.rect(48, y, 499, 24).fill('#F1F5F9');
  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#0F172A')
    .text('CHARGE CATEGORY', 60, y + 7)
    .text('AMOUNT', 440, y + 7, { width: 95, align: 'right' });

  const lineItems: Array<[string, number]> = [
    ['Consultation Charges', data.consultation_charge],
    ['Treatment & Procedure Charges', data.treatment_charge],
    ['Medicine & Pharmacy Charges', data.medicine_charge],
    ['Laboratory & Diagnostic Charges', data.lab_charge],
    ['Additional Hospital Service Charges', data.service_charge],
  ];

  y += 32;
  for (const [label, amount] of lineItems) {
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#1E293B')
      .text(label, 60, y)
      .text(`${sym}${Number(amount).toFixed(2)}`, 440, y, { width: 95, align: 'right' });
    doc
      .moveTo(48, y + 18)
      .lineTo(547, y + 18)
      .strokeColor('#E2E8F0')
      .lineWidth(0.5)
      .stroke();
    y += 26;
  }

  // Summary Block
  y += 12;
  const summaryRows: Array<[string, string, boolean]> = [
    ['Subtotal', `${sym}${Number(data.subtotal).toFixed(2)}`, false],
    ['Discount', `-${sym}${Number(data.discount).toFixed(2)}`, false],
    [`Tax (${Number(data.tax_rate).toFixed(1)}%)`, `${sym}${Number(data.tax_amount).toFixed(2)}`, false],
    ['Total Amount', `${sym}${Number(data.total_amount).toFixed(2)}`, true],
    ['Amount Paid', `${sym}${Number(data.paid_amount).toFixed(2)}`, false],
    [
      'Balance Due',
      `${sym}${Math.max(0, Number(data.total_amount) - Number(data.paid_amount)).toFixed(2)}`,
      true,
    ],
  ];

  for (const [label, val, bold] of summaryRows) {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(bold ? 11 : 10)
      .fillColor(bold ? '#0F172A' : '#475569')
      .text(label, 310, y, { width: 120, align: 'right' })
      .text(val, 440, y, { width: 95, align: 'right' });
    y += 20;
  }

  // Bank remittance section
  if (data.bank_name) {
    y += 18;
    const boxHeight = data.upi_id ? 78 : 68;
    doc.rect(48, y, 499, boxHeight).fill('#F8FAFC').stroke('#CBD5E1');
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#0F172A')
      .text('HOSPITAL BANK & UPI REMITTANCE DETAILS', 60, y + 10);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#334155')
      .text(
        `Bank: ${data.bank_name}   |   Account Holder: ${data.account_holder || data.hospital_name}`,
        60,
        y + 26
      )
      .text(
        `Account: ${maskAccountNumber(data.account_number || '')}   |   IFSC Code: ${data.routing_or_ifsc || 'On file'}`,
        60,
        y + 42
      );
    if (data.upi_id) {
      doc.text(`Official UPI ID: ${data.upi_id}`, 60, y + 58);
    }
    y += boxHeight + 12;
  }

  if (data.notes) {
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#475569')
      .text('Notes:', 48, y + 10);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text(data.notes, 48, y + 24, { width: 499 });
  }

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#64748B')
    .text(
      `Thank you for trusting ${data.hospital_name}. This invoice was generated electronically by MediCare HMS.`,
      48,
      760,
      { align: 'center', width: 499 }
    );

  doc.end();
}
