import db from '../config/db.ts';
import { sendEmail } from './emailService.ts';

export interface CreateNotificationInput {
  userId?: number | null;
  targetRole?: 'all' | 'admin' | 'doctor' | 'receptionist' | 'patient' | null;
  title: string;
  message: string;
  category: 'appointment' | 'billing' | 'announcement' | 'system';
  emailTo?: string;
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
  let emailStatus = 'In-App Only';

  if (input.emailTo) {
    emailStatus = await sendEmail({
      to: input.emailTo,
      subject: `[MediCare] ${input.title}`,
      text: input.message,
    });
  }

  db.prepare(
    `INSERT INTO notifications (user_id, target_role, title, message, category, email_status)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    input.userId ?? null,
    input.targetRole ?? null,
    input.title,
    input.message,
    input.category,
    emailStatus
  );
}
