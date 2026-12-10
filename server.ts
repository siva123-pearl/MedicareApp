import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import './server/config/db.ts';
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
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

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

  // Explicit 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediCare HMS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MediCare server:', err);
  process.exit(1);
});
