import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { getHospitalSettings } from './server/config/db.ts';
import appointmentsRouter from './server/routes/appointments.ts';
import authRouter from './server/routes/auth.ts';
import bankAccountsRouter from './server/routes/bankAccounts.ts';
import billsRouter from './server/routes/bills.ts';
import departmentsRouter from './server/routes/departments.ts';
import doctorsRouter from './server/routes/doctors.ts';
import notificationsRouter from './server/routes/notifications.ts';
import patientsRouter from './server/routes/patients.ts';
import publicRouter from './server/routes/public.ts';
import reportsRouter from './server/routes/reports.ts';
import settingsRouter from './server/routes/settings.ts';
import usersRouter from './server/routes/users.ts';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Allow Capacitor Android/iOS mobile app origins and configured CORS origins
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      'https://localhost',
      'http://localhost',
      'capacitor://localhost',
      ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()) : []),
    ]);
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'MediCare HMS' });
  });

  // Modular REST API routes
  app.use('/api/public', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/doctors', doctorsRouter);
  app.use('/api/patients', patientsRouter);
  app.use('/api/appointments', appointmentsRouter);
  app.use('/api/bills', billsRouter);
  app.use('/api/bank-accounts', bankAccountsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/settings', settingsRouter);

  // Google Play Store Compliance: Public Privacy Policy & Account Deletion Pages
  const escapeHtml = (value: string): string =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  app.get('/privacy-policy', (_req, res) => {
    const settings = getHospitalSettings();
    const hospitalName = escapeHtml(settings.hospital_name || 'Siva Hospital');
    const contactEmail = escapeHtml(settings.hospital_email || 'care@medicarehospital.org');
    const contactPhone = escapeHtml(settings.hospital_phone || '');

    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Privacy Policy — ${hospitalName} (MediCare HMS)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; }
    main { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    h1 { font-size: 1.5rem; margin-top: 0; color: #0369a1; }
    h2 { font-size: 1.1rem; margin-top: 24px; color: #0f172a; }
    p, li { font-size: 0.95rem; color: #334155; }
    a { color: #0284c7; }
  </style>
</head>
<body>
  <main>
    <h1>Privacy Policy — ${hospitalName} (MediCare HMS)</h1>
    <p>Effective Date: December 2026</p>
    <p>${hospitalName} — MediCare HMS collects only the personal and clinical information needed to register patients, schedule doctor appointments, issue hospital invoices, and deliver clinical notifications.</p>

    <h2>1. Information We Collect</h2>
    <ul>
      <li><strong>Account &amp; Profile Details:</strong> Full name, email address, phone number, role, and optional patient medical demographics (date of birth, gender, blood group, address, emergency contact, and allergies).</li>
      <li><strong>Appointment &amp; Clinical Records:</strong> Selected department, physician, visit date/slot, reason for visit, consultation notes, and prescriptions.</li>
      <li><strong>Billing &amp; UPI Payment References:</strong> Itemized hospital charges, advance deposit amounts, invoice numbers, and user-submitted UPI or bank UTR transaction reference numbers.</li>
    </ul>

    <h2>2. Encryption &amp; Payment Security</h2>
    <ul>
      <li>All communication between the mobile/web application and our backend API is protected with <strong>HTTPS/TLS encryption in transit</strong>.</li>
      <li>Account passwords are never stored in plain text and are hashed with bcrypt on the server.</li>
      <li>UPI and bank transfers are initiated directly via your chosen UPI or banking app to the hospital's official account; MediCare HMS does not store UPI PINs, bank passwords, or full card numbers.</li>
    </ul>

    <h2>3. Data Sharing &amp; Retention</h2>
    <p>We do not sell or share patient personal data with third-party advertisers. Hospital records are accessible only to authorized hospital staff and the respective patient.</p>

    <h2>4. Account &amp; Data Deletion</h2>
    <p>You may permanently delete your account and personal profile data directly inside the app under <strong>Profile &amp; Settings &rarr; Delete Account</strong>, or view deletion instructions at <a href="/delete-account">/delete-account</a>.</p>

    <h2>5. Contact Us</h2>
    <p>Email: <a href="mailto:${contactEmail}">${contactEmail}</a>${contactPhone ? ` &middot; Phone: ${contactPhone}` : ''}</p>
  </main>
</body>
</html>`);
  });

  app.get('/delete-account', (_req, res) => {
    const settings = getHospitalSettings();
    const hospitalName = escapeHtml(settings.hospital_name || 'Siva Hospital');
    const contactEmail = escapeHtml(settings.hospital_email || 'care@medicarehospital.org');

    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Delete Account &amp; Data — ${hospitalName} (MediCare HMS)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; }
    main { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    h1 { font-size: 1.5rem; margin-top: 0; color: #be123c; }
    h2 { font-size: 1.1rem; margin-top: 24px; color: #0f172a; }
    p, li { font-size: 0.95rem; color: #334155; }
    a { color: #0284c7; }
  </style>
</head>
<body>
  <main>
    <h1>Account &amp; Data Deletion — ${hospitalName}</h1>
    <p>Users of <strong>${hospitalName} — MediCare HMS</strong> can permanently delete their account and associated records at any time.</p>

    <h2>Option 1: Delete In-App (Immediate)</h2>
    <ol>
      <li>Sign in to the app or portal.</li>
      <li>Open <strong>Profile &amp; Settings</strong> from the menu.</li>
      <li>Scroll to <strong>Delete Account</strong>, enter your current password to confirm, and click <strong>Delete My Account</strong>.</li>
    </ol>

    <h2>Option 2: Request Deletion by Email</h2>
    <p>If you cannot sign in, send a deletion request from your registered email address to <a href="mailto:${contactEmail}">${contactEmail}</a> with the subject <em>&ldquo;Account Deletion Request&rdquo;</em>. Requests are processed within 7 business days.</p>

    <h2>What Data Is Removed</h2>
    <p>Confirming account deletion removes your login credentials, profile demographics, appointments, invoices, and notifications associated with your user account (note: the sole remaining hospital administrator account cannot be deleted until another administrator exists). Review our <a href="/privacy-policy">Privacy Policy</a> for full details.</p>
  </main>
</body>
</html>`);
  });

  // Explicit 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    if (!process.env.DISABLE_HMR && process.env.ENABLE_HMR !== 'true') {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.ENABLE_HMR === 'true' ? { server: httpServer } : false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MediCare HMS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MediCare server:', err);
  process.exit(1);
});
