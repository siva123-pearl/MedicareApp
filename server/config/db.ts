import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'medicare.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'doctor', 'receptionist', 'patient')),
    phone TEXT DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    reset_token_hash TEXT,
    reset_token_expires TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    head_doctor_name TEXT DEFAULT '',
    floor_wing TEXT DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    doctor_code TEXT NOT NULL UNIQUE,
    department_id INTEGER NOT NULL,
    specialization TEXT NOT NULL,
    qualification TEXT NOT NULL,
    experience_years INTEGER NOT NULL DEFAULT 0,
    consultation_fee REAL NOT NULL DEFAULT 0,
    availability_status TEXT NOT NULL DEFAULT 'Available' CHECK (availability_status IN ('Available', 'In Consultation', 'On Leave', 'Unavailable')),
    available_days TEXT NOT NULL DEFAULT 'Mon, Tue, Wed, Thu, Fri',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    patient_code TEXT NOT NULL UNIQUE,
    date_of_birth TEXT DEFAULT '',
    gender TEXT DEFAULT 'Prefer not to say',
    blood_group TEXT DEFAULT '',
    address TEXT DEFAULT '',
    emergency_contact_name TEXT DEFAULT '',
    emergency_contact_phone TEXT DEFAULT '',
    allergies TEXT DEFAULT '',
    medical_notes TEXT DEFAULT '',
    registration_date TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appointment_code TEXT NOT NULL UNIQUE,
    patient_id INTEGER NOT NULL,
    doctor_id INTEGER NOT NULL,
    department_id INTEGER NOT NULL,
    appointment_date TEXT NOT NULL,
    time_slot TEXT NOT NULL,
    reason TEXT NOT NULL,
    clinical_notes TEXT DEFAULT '',
    prescription TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
    created_by_user_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
    FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT,
    FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_doctor_slot
    ON appointments (doctor_id, appointment_date, time_slot)
    WHERE status IN ('Pending', 'Confirmed');

  CREATE TABLE IF NOT EXISTS hospital_bank_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_code TEXT NOT NULL UNIQUE,
    bank_name TEXT NOT NULL,
    account_holder TEXT NOT NULL,
    account_number TEXT NOT NULL,
    routing_or_ifsc TEXT NOT NULL,
    swift_code TEXT DEFAULT '',
    branch_name TEXT DEFAULT '',
    account_type TEXT NOT NULL DEFAULT 'Current Account',
    upi_id TEXT DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_code TEXT NOT NULL UNIQUE,
    patient_id INTEGER NOT NULL,
    appointment_id INTEGER,
    consultation_charge REAL NOT NULL DEFAULT 0,
    treatment_charge REAL NOT NULL DEFAULT 0,
    medicine_charge REAL NOT NULL DEFAULT 0,
    lab_charge REAL NOT NULL DEFAULT 0,
    service_charge REAL NOT NULL DEFAULT 0,
    subtotal REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    tax_rate REAL NOT NULL DEFAULT 5,
    tax_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
    payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Unpaid', 'Partially Paid', 'Paid')),
    payment_reference TEXT DEFAULT '',
    bank_account_id INTEGER,
    notes TEXT DEFAULT '',
    issued_by_user_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
    FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL,
    FOREIGN KEY (bank_account_id) REFERENCES hospital_bank_accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (issued_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    target_role TEXT CHECK (target_role IN ('all', 'admin', 'doctor', 'receptionist', 'patient')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'system',
    is_read INTEGER NOT NULL DEFAULT 0,
    email_status TEXT NOT NULL DEFAULT 'In-App Only',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS hospital_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const defaultSettings: Array<[string, string]> = [
  ['hospital_name', 'MediCare General Hospital'],
  ['hospital_tagline', 'Clinical Excellence & Compassionate Care'],
  ['hospital_address', '420 Medical Center Parkway, Suite 100, San Francisco, CA 94107'],
  ['hospital_phone', '+1 (415) 555-0190'],
  ['hospital_email', 'care@medicarehospital.org'],
  ['default_tax_rate', '5'],
  ['currency_symbol', '₹'],
  ['announcement_banner', 'Outpatient clinics open Monday through Saturday, 08:00 AM – 06:00 PM.'],
];

const insertSetting = db.prepare(
  'INSERT OR IGNORE INTO hospital_settings (key, value) VALUES (?, ?)'
);
for (const [k, v] of defaultSettings) {
  insertSetting.run(k, v);
}

const migratedInr = db
  .prepare("SELECT value FROM hospital_settings WHERE key = 'currency_migrated_inr'")
  .get() as { value: string } | undefined;
if (!migratedInr) {
  db.prepare(
    "UPDATE hospital_settings SET value = '₹', updated_at = datetime('now') WHERE key = 'currency_symbol' AND value = '$'"
  ).run();
  insertSetting.run('currency_migrated_inr', '1');
}

// Ensure upi_id column exists in hospital_bank_accounts and payment_reference exists in bills
try {
  db.exec("ALTER TABLE hospital_bank_accounts ADD COLUMN upi_id TEXT DEFAULT ''");
} catch {
  // column already exists
}
try {
  db.exec("ALTER TABLE bills ADD COLUMN payment_reference TEXT DEFAULT ''");
} catch {
  // column already exists
}

// Migrate/configure genuine Indian bank accounts for siva Hospital
const migratedBank = db
  .prepare("SELECT value FROM hospital_settings WHERE key = 'bank_migrated_original_inr'")
  .get() as { value: string } | undefined;

if (!migratedBank) {
  // Update Account 1 / Pacific Coast to State Bank of India
  db.prepare(`
    UPDATE hospital_bank_accounts
    SET bank_name = 'State Bank of India',
        account_holder = 'siva Hospital',
        account_number = '395242132801',
        routing_or_ifsc = 'SBIN0000800',
        swift_code = 'SBININBB800',
        branch_name = 'Chennai Main Branch',
        account_type = 'Current Account',
        upi_id = '9952421328@upi',
        is_active = 1,
        updated_at = datetime('now')
    WHERE id = 1 OR bank_name LIKE '%Pacific Coast%'
  `).run();

  // Update Account 2 / Bay Area to HDFC Bank
  db.prepare(`
    UPDATE hospital_bank_accounts
    SET bank_name = 'HDFC Bank',
        account_holder = 'siva Hospital',
        account_number = '50200099524213',
        routing_or_ifsc = 'HDFC0000124',
        swift_code = 'HDFCINBB',
        branch_name = 'Anna Salai Branch',
        account_type = 'Current Account',
        upi_id = 'sivahospital@okhdfcbank',
        is_active = 1,
        updated_at = datetime('now')
    WHERE id = 2 OR bank_name LIKE '%Bay Area Reserve%'
  `).run();

  const count = (db.prepare('SELECT COUNT(*) as c FROM hospital_bank_accounts').get() as { c: number }).c;
  if (count === 0) {
    db.prepare(`
      INSERT INTO hospital_bank_accounts (
        account_code, bank_name, account_holder, account_number,
        routing_or_ifsc, swift_code, branch_name, account_type, upi_id, is_active
      ) VALUES
      ('BNK-001', 'State Bank of India', 'siva Hospital', '395242132801', 'SBIN0000800', 'SBININBB800', 'Chennai Main Branch', 'Current Account', '9952421328@upi', 1),
      ('BNK-002', 'HDFC Bank', 'siva Hospital', '50200099524213', 'HDFC0000124', 'HDFCINBB', 'Anna Salai Branch', 'Current Account', 'sivahospital@okhdfcbank', 1)
    `).run();
  }

  insertSetting.run('bank_migrated_original_inr', '1');
}

const baseDepartments: Array<[string, string, string, string, string]> = [
  ['DEPT-CARD', 'Cardiology', 'Interventional cardiology, echocardiography, and preventive heart care.', 'Dr. Elena Rostova', 'East Wing · Floor 3'],
  ['DEPT-NEUR', 'Neurology', 'Stroke unit, electroencephalography, and neuromuscular clinics.', 'Dr. Marcus Vance', 'West Wing · Floor 4'],
  ['DEPT-ORTH', 'Orthopedics', 'Joint reconstruction, sports medicine, and trauma rehabilitation.', 'Dr. Priya Nair', 'North Wing · Floor 2'],
  ['DEPT-PEDI', 'Pediatrics', 'Neonatal wellness, immunizations, and adolescent medicine.', 'Dr. Samuel Okafor', 'South Wing · Floor 1'],
  ['DEPT-GENM', 'General Medicine', 'Primary diagnostic medicine, chronic care, and preventive screenings.', 'Dr. Clara Chen', 'Main Atrium · Floor 1'],
];

const insertBaseDept = db.prepare(
  'INSERT OR IGNORE INTO departments (code, name, description, head_doctor_name, floor_wing) VALUES (?, ?, ?, ?, ?)'
);
for (const dept of baseDepartments) {
  insertBaseDept.run(...dept);
}

export function getHospitalSettings(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM hospital_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export function seedSampleHospitalData(staffPasswordHash: string, createdByAdminId: number): {
  seeded: boolean;
  message: string;
} {
  const existingDocs = (db.prepare('SELECT COUNT(*) as c FROM doctors').get() as { c: number }).c;
  if (existingDocs > 0) {
    return { seeded: false, message: 'Sample clinical records already exist.' };
  }

  const runSeed = db.transaction(() => {
    const deptInsert = db.prepare(
      'INSERT OR IGNORE INTO departments (code, name, description, head_doctor_name, floor_wing) VALUES (?, ?, ?, ?, ?)'
    );
    deptInsert.run('DEPT-CARD', 'Cardiology', 'Interventional cardiology, echocardiography, and preventive heart care.', 'Dr. Elena Rostova', 'East Wing · Floor 3');
    deptInsert.run('DEPT-NEUR', 'Neurology', 'Stroke unit, electroencephalography, and neuromuscular clinics.', 'Dr. Marcus Vance', 'West Wing · Floor 4');
    deptInsert.run('DEPT-ORTH', 'Orthopedics', 'Joint reconstruction, sports medicine, and trauma rehabilitation.', 'Dr. Priya Nair', 'North Wing · Floor 2');
    deptInsert.run('DEPT-PEDI', 'Pediatrics', 'Neonatal wellness, immunizations, and adolescent medicine.', 'Dr. Samuel Okafor', 'South Wing · Floor 1');
    deptInsert.run('DEPT-GENM', 'General Medicine', 'Primary diagnostic medicine, chronic care, and preventive screenings.', 'Dr. Clara Chen', 'Main Atrium · Floor 1');

    const getDeptId = (code: string) =>
      (db.prepare('SELECT id FROM departments WHERE code = ?').get(code) as { id: number }).id;
    const d1 = getDeptId('DEPT-CARD');
    const d2 = getDeptId('DEPT-NEUR');
    const d3 = getDeptId('DEPT-ORTH');
    const d5 = getDeptId('DEPT-GENM');

    const userInsert = db.prepare(
      'INSERT INTO users (user_code, name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const docUser1 = userInsert.run('USR-DOC-101', 'Dr. Elena Rostova', 'elena.rostova@medicare.local', staffPasswordHash, 'doctor', '+1 (415) 555-0111').lastInsertRowid as number;
    const docUser2 = userInsert.run('USR-DOC-102', 'Dr. Marcus Vance', 'marcus.vance@medicare.local', staffPasswordHash, 'doctor', '+1 (415) 555-0112').lastInsertRowid as number;
    const docUser3 = userInsert.run('USR-DOC-103', 'Dr. Priya Nair', 'priya.nair@medicare.local', staffPasswordHash, 'doctor', '+1 (415) 555-0113').lastInsertRowid as number;
    const docUser4 = userInsert.run('USR-DOC-104', 'Dr. Clara Chen', 'clara.chen@medicare.local', staffPasswordHash, 'doctor', '+1 (415) 555-0114').lastInsertRowid as number;

    const recUser1 = userInsert.run('USR-REC-201', 'Hannah Morales', 'reception@medicare.local', staffPasswordHash, 'receptionist', '+1 (415) 555-0120').lastInsertRowid as number;

    const patUser1 = userInsert.run('USR-PAT-301', 'Liam Henderson', 'liam.henderson@patient.local', staffPasswordHash, 'patient', '+1 (415) 555-0141').lastInsertRowid as number;
    const patUser2 = userInsert.run('USR-PAT-302', 'Sophia Alverez', 'sophia.alverez@patient.local', staffPasswordHash, 'patient', '+1 (415) 555-0142').lastInsertRowid as number;
    const patUser3 = userInsert.run('USR-PAT-303', 'Noah Takahashi', 'noah.takahashi@patient.local', staffPasswordHash, 'patient', '+1 (415) 555-0143').lastInsertRowid as number;

    const docInsert = db.prepare(
      'INSERT INTO doctors (user_id, doctor_code, department_id, specialization, qualification, experience_years, consultation_fee, availability_status, available_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const doc1 = docInsert.run(docUser1, 'DOC-1001', d1, 'Clinical Cardiology', 'MD, FACC', 14, 800, 'Available', 'Mon, Tue, Wed, Thu, Fri').lastInsertRowid as number;
    const doc2 = docInsert.run(docUser2, 'DOC-1002', d2, 'Vascular Neurology', 'MD, PhD', 11, 1000, 'Available', 'Mon, Wed, Thu, Fri').lastInsertRowid as number;
    const doc3 = docInsert.run(docUser3, 'DOC-1003', d3, 'Sports Orthopedics', 'MS Ortho, FRCS', 9, 750, 'Available', 'Tue, Wed, Thu, Sat').lastInsertRowid as number;
    const doc4 = docInsert.run(docUser4, 'DOC-1004', d5, 'Internal Medicine', 'MD, FACP', 12, 600, 'Available', 'Mon, Tue, Thu, Fri, Sat').lastInsertRowid as number;

    const patInsert = db.prepare(
      'INSERT INTO patients (user_id, patient_code, date_of_birth, gender, blood_group, address, emergency_contact_name, emergency_contact_phone, allergies, medical_notes, registration_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const p1 = patInsert.run(patUser1, 'PAT-2026-001', '1984-05-14', 'Male', 'O+', '742 Cedar Street', 'Claire Henderson', '+1 (415) 555-0181', 'Penicillin', 'Mild hypertension controlled with lifestyle monitoring.', '2026-10-02').lastInsertRowid as number;
    const p2 = patInsert.run(patUser2, 'PAT-2026-002', '1991-11-23', 'Female', 'A+', '1190 Oakwood Ave', 'Diego Alverez', '+1 (415) 555-0182', 'None known', 'Recurring seasonal migraines.', '2026-11-11').lastInsertRowid as number;
    const p3 = patInsert.run(patUser3, 'PAT-2026-003', '1977-03-08', 'Male', 'B+', '88 Marina Blvd', 'Yuki Takahashi', '+1 (415) 555-0183', 'Sulfa drugs', 'Post-meniscus physical therapy follow-up.', '2026-11-25').lastInsertRowid as number;

    const bankInsert = db.prepare(
      'INSERT INTO hospital_bank_accounts (account_code, bank_name, account_holder, account_number, routing_or_ifsc, swift_code, branch_name, account_type, upi_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const b1 = bankInsert.run('BNK-001', 'State Bank of India', 'siva Hospital', '395242132801', 'SBIN0000800', 'SBININBB800', 'Chennai Main Branch', 'Current Account', '9952421328@upi', 1).lastInsertRowid as number;
    bankInsert.run('BNK-002', 'HDFC Bank', 'siva Hospital', '50200099524213', 'HDFC0000124', 'HDFCINBB', 'Anna Salai Branch', 'Current Account', 'sivahospital@okhdfcbank', 1);

    const today = new Date();
    const fmtDate = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offsetDays);
      return d.toISOString().slice(0, 10);
    };

    const aptInsert = db.prepare(
      'INSERT INTO appointments (appointment_code, patient_id, doctor_id, department_id, appointment_date, time_slot, reason, clinical_notes, prescription, status, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const a1 = aptInsert.run('APT-2026-0101', p1, doc1, d1, fmtDate(-20), '09:30 AM', 'Annual cardiac lipid & ECG review', 'Normal sinus rhythm. BP 124/78 mmHg.', 'Continue daily 30-min walk and low-sodium diet.', 'Completed', recUser1).lastInsertRowid as number;
    const a2 = aptInsert.run('APT-2026-0102', p2, doc2, d2, fmtDate(-5), '11:00 AM', 'Migraine frequency evaluation', 'Tension-migraine overlap; MRI clear.', 'Sumatriptan 50mg PRN; hydration log.', 'Completed', recUser1).lastInsertRowid as number;
    aptInsert.run('APT-2026-0103', p3, doc3, d3, fmtDate(0), '10:30 AM', 'Right knee flexion assessment', '', '', 'Confirmed', recUser1);
    aptInsert.run('APT-2026-0104', p1, doc4, d5, fmtDate(1), '02:00 PM', 'Quarterly wellness blood panel', '', '', 'Pending', patUser1);
    aptInsert.run('APT-2026-0105', p2, doc1, d1, fmtDate(-12), '03:30 PM', 'Palpitation screening', '', '', 'Cancelled', patUser2);

    const billInsert = db.prepare(
      'INSERT INTO bills (bill_code, patient_id, appointment_id, consultation_charge, treatment_charge, medicine_charge, lab_charge, service_charge, subtotal, discount, tax_rate, tax_amount, total_amount, paid_amount, payment_method, payment_status, bank_account_id, notes, issued_by_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    billInsert.run('INV-2026-0101', p1, a1, 800, 350, 200, 450, 100, 1900, 100, 5, 90, 1890, 1890, 'Bank Transfer', 'Paid', b1, 'Settled via wire confirmation.', recUser1, fmtDate(-19) + ' 10:15:00');
    billInsert.run('INV-2026-0102', p2, a2, 1000, 300, 250, 600, 100, 2250, 0, 5, 112.5, 2362.5, 1200, 'Card', 'Partially Paid', b1, 'Partial deposit received.', recUser1, fmtDate(-4) + ' 14:30:00');
    billInsert.run('INV-2026-0103', p3, null, 750, 500, 180, 400, 70, 1900, 0, 5, 95, 1995, 0, 'Bank Transfer', 'Unpaid', b1, 'Orthopedic diagnostic package pending settlement.', createdByAdminId, fmtDate(0) + ' 09:00:00');

    const notifInsert = db.prepare(
      'INSERT INTO notifications (user_id, target_role, title, message, category, email_status) VALUES (?, ?, ?, ?, ?, ?)'
    );
    notifInsert.run(null, 'all', 'Outpatient Clinic Hours', 'Welcome to MediCare. Standard outpatient consultation hours run 08:00 AM to 06:00 PM.', 'announcement', 'In-App Only');
    notifInsert.run(docUser3, 'doctor', 'Confirmed Today: Right Knee Assessment', 'Patient Noah Takahashi (PAT-2026-003) is confirmed for 10:30 AM.', 'appointment', 'In-App Only');
    notifInsert.run(patUser3, 'patient', 'Invoice Issued: INV-2026-0103', 'A new invoice of ₹1995.00 has been generated for your Orthopedic diagnostic package.', 'billing', 'In-App Only');
  });

  runSeed();
  return { seeded: true, message: 'Sample departments, doctors, receptionist, patients, appointments, bills, and bank accounts created.' };
}

export default db;
