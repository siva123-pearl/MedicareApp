export type UserRole = 'admin' | 'doctor' | 'receptionist' | 'patient';

export interface AuthUser {
  id: number;
  user_code: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  is_active: number;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  description: string;
  head_doctor_name: string;
  floor_wing: string;
  is_active: number;
  doctor_count?: number;
}

export interface Doctor {
  id: number;
  user_id: number;
  doctor_code: string;
  department_id: number;
  department_name: string;
  floor_wing?: string;
  name: string;
  email: string;
  phone: string;
  is_active: number;
  specialization: string;
  qualification: string;
  experience_years: number;
  consultation_fee: number;
  availability_status: 'Available' | 'In Consultation' | 'On Leave' | 'Unavailable';
  available_days: string;
}

export interface Patient {
  id: number;
  user_id: number;
  patient_code: string;
  name: string;
  email: string;
  phone: string;
  is_active: number;
  date_of_birth: string;
  gender: string;
  blood_group: string;
  address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  allergies: string;
  medical_notes: string;
  registration_date: string;
}

export interface Appointment {
  id: number;
  appointment_code: string;
  patient_id: number;
  patient_code: string;
  patient_name: string;
  patient_email?: string;
  patient_phone?: string;
  gender?: string;
  blood_group?: string;
  allergies?: string;
  medical_notes?: string;
  doctor_id: number;
  doctor_code: string;
  doctor_name: string;
  specialization?: string;
  consultation_fee?: number;
  department_id: number;
  department_name: string;
  appointment_date: string;
  time_slot: string;
  reason: string;
  clinical_notes: string;
  prescription: string;
  status: 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
  created_at: string;
  bill_id?: number | null;
  bill_code?: string | null;
  bill_total_amount?: number | null;
  bill_paid_amount?: number | null;
  bill_payment_status?: 'Unpaid' | 'Partially Paid' | 'Paid' | null;
  bill_payment_reference?: string | null;
}

export interface Bill {
  id: number;
  bill_code: string;
  patient_id: number;
  patient_code: string;
  patient_name: string;
  patient_email?: string;
  appointment_id: number | null;
  appointment_code?: string | null;
  appointment_date?: string | null;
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
  payment_method: string;
  payment_status: 'Unpaid' | 'Partially Paid' | 'Paid';
  payment_reference?: string | null;
  bank_account_id: number | null;
  bank_name?: string | null;
  masked_account_number?: string | null;
  upi_id?: string | null;
  notes: string;
  created_at: string;
}

export interface BankAccount {
  id: number;
  account_code: string;
  bank_name: string;
  account_holder: string;
  account_number?: string;
  masked_account_number: string;
  routing_or_ifsc?: string;
  masked_routing_or_ifsc?: string;
  swift_code?: string;
  branch_name: string;
  account_type: string;
  upi_id?: string;
  is_active: number;
}

export interface NotificationItem {
  id: number;
  user_id: number | null;
  target_role: string | null;
  title: string;
  message: string;
  category: string;
  is_read: number;
  email_status: string;
  created_at: string;
}

export interface ReceptionistUser {
  id: number;
  user_code: string;
  name: string;
  email: string;
  phone: string;
  is_active: number;
  created_at: string;
}

export interface HospitalSettings {
  hospital_name: string;
  hospital_tagline: string;
  hospital_address: string;
  hospital_phone: string;
  hospital_email: string;
  default_tax_rate: string;
  currency_symbol: string;
  announcement_banner: string;
}

export interface AdminReport {
  totals: {
    totalPatients: number;
    totalDoctors: number;
    totalReceptionists: number;
    totalDepartments: number;
    totalAppointments: number;
    pendingAppointments: number;
    confirmedAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    totalRevenue: number;
    totalBilled: number;
    unpaidBillsCount: number;
    outstandingBalance: number;
  };
  monthlyRevenue: Array<{
    month: string;
    billed: number;
    collected: number;
    invoice_count: number;
  }>;
  departmentAppointments: Array<{
    department: string;
    total: number;
    completed: number;
    active: number;
  }>;
  statusBreakdown: Array<{
    status: string;
    count: number;
  }>;
}

export interface DailyReport {
  summary: {
    date: string;
    total: number;
    pending: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    totalPatients: number;
    unpaidBills: number;
  };
  appointments: Appointment[];
}
