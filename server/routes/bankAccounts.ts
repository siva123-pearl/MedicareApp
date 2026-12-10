import { Router, type Response } from 'express';
import db from '../config/db.ts';
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { generateCode, maskAccountNumber, maskRoutingNumber } from '../utils/helpers.ts';

const router = Router();
router.use(authenticate);

// List bank accounts: Admin sees full unmasked details; Receptionist/Patient see active masked accounts only
router.get('/', requireRole('admin', 'receptionist', 'patient'), (req: AuthenticatedRequest, res: Response) => {
  const isAdmin = req.user!.role === 'admin';
  const rows = db
    .prepare(
      `SELECT * FROM hospital_bank_accounts ${isAdmin ? '' : 'WHERE is_active = 1'} ORDER BY id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const accounts = rows.map((row) => {
    if (isAdmin) {
      return {
        ...row,
        masked_account_number: maskAccountNumber(String(row.account_number || '')),
      };
    }
    return {
      id: row.id,
      account_code: row.account_code,
      bank_name: row.bank_name,
      account_holder: row.account_holder,
      masked_account_number: maskAccountNumber(String(row.account_number || '')),
      masked_routing_or_ifsc: maskRoutingNumber(String(row.routing_or_ifsc || '')),
      branch_name: row.branch_name,
      account_type: row.account_type,
      is_active: row.is_active,
    };
  });

  res.json({ bankAccounts: accounts });
});

// Add hospital bank account (Admin only)
router.post('/', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const {
    bank_name,
    account_holder,
    account_number,
    routing_or_ifsc,
    swift_code,
    branch_name,
    account_type,
  } = req.body ?? {};

  if (!bank_name || !account_holder || !account_number || !routing_or_ifsc) {
    res.status(400).json({
      error: 'Bank name, account holder, account number, and routing/IFSC code are required.',
    });
    return;
  }

  const code = generateCode('BNK', 'hospital_bank_accounts', 'account_code');
  const result = db
    .prepare(
      `INSERT INTO hospital_bank_accounts (
        account_code, bank_name, account_holder, account_number,
        routing_or_ifsc, swift_code, branch_name, account_type, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      code,
      String(bank_name).trim(),
      String(account_holder).trim(),
      String(account_number).trim(),
      String(routing_or_ifsc).trim(),
      String(swift_code || '').trim(),
      String(branch_name || '').trim(),
      String(account_type || 'Checking').trim()
    );

  const created = db
    .prepare('SELECT * FROM hospital_bank_accounts WHERE id = ?')
    .get(result.lastInsertRowid);
  res.status(201).json({ bankAccount: created });
});

// Update or activate/deactivate bank account (Admin only)
router.patch('/:id', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM hospital_bank_accounts WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Bank account not found.' });
    return;
  }

  const {
    bank_name,
    account_holder,
    account_number,
    routing_or_ifsc,
    swift_code,
    branch_name,
    account_type,
    is_active,
  } = req.body ?? {};

  db.prepare(
    `UPDATE hospital_bank_accounts SET
      bank_name = ?,
      account_holder = ?,
      account_number = ?,
      routing_or_ifsc = ?,
      swift_code = ?,
      branch_name = ?,
      account_type = ?,
      is_active = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    bank_name !== undefined ? String(bank_name).trim() : existing.bank_name,
    account_holder !== undefined ? String(account_holder).trim() : existing.account_holder,
    account_number !== undefined ? String(account_number).trim() : existing.account_number,
    routing_or_ifsc !== undefined ? String(routing_or_ifsc).trim() : existing.routing_or_ifsc,
    swift_code !== undefined ? String(swift_code).trim() : existing.swift_code,
    branch_name !== undefined ? String(branch_name).trim() : existing.branch_name,
    account_type !== undefined ? String(account_type).trim() : existing.account_type,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    id
  );

  const updated = db.prepare('SELECT * FROM hospital_bank_accounts WHERE id = ?').get(id);
  res.json({ bankAccount: updated });
});

export default router;
