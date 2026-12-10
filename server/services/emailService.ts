import nodemailer from 'nodemailer';

export interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export async function sendEmail(payload: EmailPayload): Promise<string> {
  if (!isSmtpConfigured()) {
    return 'In-App Only (SMTP unconfigured)';
  }

  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST?.trim(),
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER?.trim(),
        pass: process.env.SMTP_PASS?.trim(),
      },
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim(),
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return 'Email Sent';
  } catch (err) {
    console.error('Nodemailer dispatch failed:', err instanceof Error ? err.message : err);
    return 'Email Failed (In-App Saved)';
  }
}
