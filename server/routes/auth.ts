import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router, type Response } from 'express';
import db, { getHospitalSettings, seedSampleHospitalData } from '../config/db.ts';
import {
  authenticate,
  signToken,
  type AuthenticatedRequest,
  type AuthUser,
} from '../middleware/auth.ts';
import { isSmtpConfigured, sendEmail } from '../services/emailService.ts';
import { createNotification } from '../services/notificationService.ts';
import { generateCode, isValidEmail } from '../utils/helpers.ts';

const router = Router();

function getAdminCount(): number {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as {
    cnt: number;
  };
  return row.cnt;
}

function getFullUserContext(user: AuthUser) {
  let doctorProfile = null;
  let patientProfile = null;

  if (user.role === 'doctor') {
    doctorProfile = db
      .prepare(
        `SELECT d.*, dep.name as department_name
         FROM doctors d
         JOIN departments dep ON d.department_id = dep.id
         WHERE d.user_id = ?`
      )
      .get(user.id);
  } else if (user.role === 'patient') {
    patientProfile = db
      .prepare('SELECT * FROM patients WHERE user_id = ?')
      .get(user.id);
  }

  return {
    user,
    doctorProfile,
    patientProfile,
    hospitalSettings: getHospitalSettings(),
  };
}

// Check if initial admin setup is required
router.get('/bootstrap-status', (_req, res: Response) => {
  const adminCount = getAdminCount();
  const passcodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const settings = getHospitalSettings();
  res.json({
    needsAdminSetup: adminCount === 0,
    passcodeConfigured,
    smtpConfigured: isSmtpConfigured(),
    hospitalName: settings.hospital_name || 'MediCare General Hospital',
  });
});

// One-time atomic first-run administrator setup
router.post('/setup-admin', async (req, res: Response) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      adminPasscode,
      loadSampleData,
      sampleStaffPassword,
    } = req.body ?? {};

    if (getAdminCount() > 0) {
      res.status(409).json({ error: 'Hospital administrator has already been initialized. Please sign in.' });
      return;
    }

    const requiredPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (requiredPasscode && adminPasscode !== requiredPasscode) {
      res.status(403).json({ error: 'Invalid server administrator passcode.' });
      return;
    }

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const cleanPhone = String(phone || '').trim();

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Administrator full name is required.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    if (loadSampleData) {
      const staffPwd = String(sampleStaffPassword || '').trim();
      if (staffPwd.length < 8) {
        res.status(400).json({
          error: 'Please set a sample staff/patient password of at least 8 characters when loading sample data.',
        });
        return;
      }
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const userCode = generateCode('USR-ADM', 'users', 'user_code');

    const result = db
      .prepare(
        `INSERT INTO users (user_code, name, email, password_hash, role, phone, is_active)
         VALUES (?, ?, ?, ?, 'admin', ?, 1)`
      )
      .run(userCode, cleanName, cleanEmail, passwordHash, cleanPhone);

    const adminId = result.lastInsertRowid as number;

    if (loadSampleData) {
      const staffHash = await bcrypt.hash(String(sampleStaffPassword), 10);
      seedSampleHospitalData(staffHash, adminId);
    }

    const adminUser = db
      .prepare('SELECT id, user_code, name, email, role, phone, is_active FROM users WHERE id = ?')
      .get(adminId) as AuthUser;

    const token = signToken(adminUser);

    await createNotification({
      userId: adminUser.id,
      targetRole: 'admin',
      title: 'Administrator Account Initialized',
      message: `MediCare system workspace initialized by ${adminUser.name}.`,
      category: 'system',
    });

    res.status(201).json({
      token,
      ...getFullUserContext(adminUser),
    });
  } catch (err) {
    console.error('Setup admin error:', err);
    res.status(500).json({ error: 'Failed to initialize administrator account.' });
  }
});

// Patient self-registration
router.post('/register', async (req, res: Response) => {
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
    } = req.body ?? {};

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const cleanPhone = String(phone || '').trim();

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const userCode = generateCode('USR-PAT', 'users', 'user_code');
    const patientCode = generateCode('PAT-2026', 'patients', 'patient_code');

    const createPatientTx = db.transaction(() => {
      const userRes = db
        .prepare(
          `INSERT INTO users (user_code, name, email, password_hash, role, phone, is_active)
           VALUES (?, ?, ?, ?, 'patient', ?, 1)`
        )
        .run(userCode, cleanName, cleanEmail, passwordHash, cleanPhone);

      const userId = userRes.lastInsertRowid as number;
      db.prepare(
        `INSERT INTO patients (
          user_id, patient_code, date_of_birth, gender, blood_group, address,
          emergency_contact_name, emergency_contact_phone, allergies
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        userId,
        patientCode,
        String(date_of_birth || '').trim(),
        String(gender || 'Prefer not to say').trim(),
        String(blood_group || '').trim(),
        String(address || '').trim(),
        String(emergency_contact_name || '').trim(),
        String(emergency_contact_phone || '').trim(),
        String(allergies || '').trim()
      );
      return userId;
    });

    const userId = createPatientTx();
    const user = db
      .prepare('SELECT id, user_code, name, email, role, phone, is_active FROM users WHERE id = ?')
      .get(userId) as AuthUser;

    const token = signToken(user);

    await createNotification({
      userId: user.id,
      targetRole: 'patient',
      title: 'Welcome to MediCare',
      message: `Your patient portal (${patientCode}) is active. You can browse physicians, book appointments, and view invoices.`,
      category: 'system',
      emailTo: user.email,
    });

    res.status(201).json({
      token,
      ...getFullUserContext(user),
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

// Login for all user roles
router.post('/login', async (req, res: Response) => {
  try {
    const { email, password } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!isValidEmail(cleanEmail) || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare(
        'SELECT id, user_code, name, email, password_hash, role, phone, is_active FROM users WHERE email = ?'
      )
      .get(cleanEmail) as (AuthUser & { password_hash: string }) | undefined;

    if (!row) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!row.is_active) {
      res.status(403).json({ error: 'Your account is deactivated. Please contact the administrator.' });
      return;
    }

    const valid = await bcrypt.compare(cleanPassword, row.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user: AuthUser = {
      id: row.id,
      user_code: row.user_code,
      name: row.name,
      email: row.email,
      role: row.role,
      phone: row.phone,
      is_active: row.is_active,
    };

    const token = signToken(user);
    res.json({
      token,
      ...getFullUserContext(user),
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign in failed.' });
  }
});

// Request email-based password reset
router.post('/forgot-password', async (req, res: Response) => {
  try {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    const user = db
      .prepare('SELECT id, name, email, is_active FROM users WHERE email = ?')
      .get(cleanEmail) as { id: number; name: string; email: string; is_active: number } | undefined;

    if (user && user.is_active) {
      const resetCode = String(crypto.randomInt(100000, 999999));
      const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      db.prepare(
        'UPDATE users SET reset_token_hash = ?, reset_token_expires = ?, updated_at = datetime(\'now\') WHERE id = ?'
      ).run(tokenHash, expiresAt, user.id);

      await sendEmail({
        to: user.email,
        subject: 'MediCare Password Reset Code',
        text: `Hello ${user.name},\n\nYour MediCare password reset verification code is: ${resetCode}\nThis code expires in 15 minutes.\n\nIf you did not request this, please ignore this email.`,
      });
    }

    res.json({
      message: isSmtpConfigured()
        ? 'If an active account matches that email, a 6-digit password reset code has been sent.'
        : 'Reset request recorded. SMTP email delivery is not configured in environment variables—contact your Administrator to set a new password or configure SMTP.',
      smtpConfigured: isSmtpConfigured(),
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

// Verify reset code and set new password
router.post('/reset-password', async (req, res: Response) => {
  try {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!isValidEmail(cleanEmail) || !code || newPassword.length < 8) {
      res.status(400).json({
        error: 'Valid email, 6-digit reset code, and a new password (8+ characters) are required.',
      });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
    const user = db
      .prepare(
        'SELECT id, reset_token_hash, reset_token_expires FROM users WHERE email = ? AND is_active = 1'
      )
      .get(cleanEmail) as
      | { id: number; reset_token_hash: string | null; reset_token_expires: string | null }
      | undefined;

    if (
      !user ||
      !user.reset_token_hash ||
      !user.reset_token_expires ||
      user.reset_token_hash !== tokenHash ||
      new Date(user.reset_token_expires).getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Invalid or expired reset verification code.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    db.prepare(
      "UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_token_expires = NULL, updated_at = datetime('now') WHERE id = ?"
    ).run(newHash, user.id);

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

// Current authenticated session profile
router.get('/me', authenticate, (req: AuthenticatedRequest, res: Response) => {
  res.json(getFullUserContext(req.user!));
});

// Update current user's own profile & optional password
router.patch('/profile', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { name, phone, currentPassword, newPassword, patientDetails } = req.body ?? {};

    const cleanName = name !== undefined ? String(name).trim() : user.name;
    const cleanPhone = phone !== undefined ? String(phone).trim() : user.phone;

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }

    if (newPassword) {
      if (!currentPassword || String(newPassword).length < 8) {
        res.status(400).json({
          error: 'Current password and a new password of at least 8 characters are required.',
        });
        return;
      }
      const row = db
        .prepare('SELECT password_hash FROM users WHERE id = ?')
        .get(user.id) as { password_hash: string };
      const match = await bcrypt.compare(String(currentPassword), row.password_hash);
      if (!match) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      const newHash = await bcrypt.hash(String(newPassword), 10);
      db.prepare(
        "UPDATE users SET name = ?, phone = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(cleanName, cleanPhone, newHash, user.id);
    } else {
      db.prepare(
        "UPDATE users SET name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(cleanName, cleanPhone, user.id);
    }

    if (user.role === 'patient' && patientDetails && typeof patientDetails === 'object') {
      db.prepare(
        `UPDATE patients SET
          date_of_birth = COALESCE(?, date_of_birth),
          gender = COALESCE(?, gender),
          blood_group = COALESCE(?, blood_group),
          address = COALESCE(?, address),
          emergency_contact_name = COALESCE(?, emergency_contact_name),
          emergency_contact_phone = COALESCE(?, emergency_contact_phone),
          allergies = COALESCE(?, allergies),
          updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        patientDetails.date_of_birth ?? null,
        patientDetails.gender ?? null,
        patientDetails.blood_group ?? null,
        patientDetails.address ?? null,
        patientDetails.emergency_contact_name ?? null,
        patientDetails.emergency_contact_phone ?? null,
        patientDetails.allergies ?? null,
        user.id
      );
    }

    const updated = db
      .prepare('SELECT id, user_code, name, email, role, phone, is_active FROM users WHERE id = ?')
      .get(user.id) as AuthUser;

    res.json(getFullUserContext(updated));
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// Permanently delete current authenticated user's account after password verification
router.delete('/account', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const password = String(req.body?.password || '');

    if (!password) {
      res.status(400).json({ error: 'Current password is required to delete your account.' });
      return;
    }

    const row = db
      .prepare('SELECT id, role, password_hash FROM users WHERE id = ?')
      .get(user.id) as { id: number; role: string; password_hash: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Incorrect password. Account was not deleted.' });
      return;
    }

    if (row.role === 'admin') {
      const otherActiveAdmins = (
        db
          .prepare(
            "SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?"
          )
          .get(row.id) as { cnt: number }
      ).cnt;

      if (otherActiveAdmins < 1) {
        res.status(400).json({
          error:
            'Cannot delete the sole remaining active administrator account. Create or activate another administrator first.',
        });
        return;
      }
    }

    db.transaction(() => {
      db.prepare('DELETE FROM users WHERE id = ?').run(row.id);
    })();

    res.json({ message: 'Your account and personal records have been permanently deleted.' });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

export default router;
