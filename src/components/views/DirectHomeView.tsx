import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Copy,
  Landmark,
  LogIn,
  Search,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../../lib/api';
import type {
  Appointment,
  AuthUser,
  BankAccount,
  Department,
  Doctor,
  HospitalSettings,
} from '../../types/medicare';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { MediCareLogo, Modal, StatusIndicator } from '../ui/Primitives';

interface DirectHomeViewProps {
  needsAdminSetup: boolean;
  hospitalSettings: HospitalSettings;
  departments: Department[];
  doctors: Doctor[];
  bankAccounts: BankAccount[];
  onOpenAuth: (mode: 'login' | 'register' | 'setup-admin') => void;
  onAuthenticated: (
    payload: {
      user: AuthUser;
      doctorProfile: any;
      patientProfile: any;
      hospitalSettings: HospitalSettings;
    },
    isNewPatientRegistration?: boolean
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function DirectHomeView({
  needsAdminSetup,
  hospitalSettings,
  departments,
  doctors,
  bankAccounts,
  onOpenAuth,
  onAuthenticated,
  onNotify,
}: DirectHomeViewProps) {
  const sym = hospitalSettings.currency_symbol || '₹';
  const [imgError, setImgError] = useState(false);
  const [filterDept, setFilterDept] = useState('');
  const [search, setSearch] = useState('');

  // Quick Patient Registration + Appointment Booking Modal
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [slots, setSlots] = useState<Array<{ time_slot: string; available: boolean }>>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [reason, setReason] = useState('');
  const [depositAmount, setDepositAmount] = useState('100');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [bookingStep, setBookingStep] = useState<1 | 2 | 3 | 4>(1);
  const [modalAuthMode, setModalAuthMode] = useState<'register' | 'login'>('register');
  const [registeredAuth, setRegisteredAuth] = useState<{
    token: string;
    user: AuthUser;
    doctorProfile: any;
    patientProfile: any;
    hospitalSettings: HospitalSettings;
  } | null>(null);
  const [confirmedResult, setConfirmedResult] = useState<{
    authData: {
      token: string;
      user: AuthUser;
      doctorProfile: any;
      patientProfile: any;
      hospitalSettings: HospitalSettings;
    };
    appointment: Appointment;
  } | null>(null);
  const [patientForm, setPatientForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (bankAccounts.length > 0 && !selectedBankId) {
      setSelectedBankId(String(bankAccounts[0].id));
    }
  }, [bankAccounts, selectedBankId]);

  useEffect(() => {
    if (!bookModalOpen || !selectedDoctorId || !appointmentDate) {
      setSlots([]);
      return;
    }
    const loadSlots = async () => {
      setSlotsLoading(true);
      try {
        const res = await apiRequest<{
          slots: Array<{ time_slot: string; available: boolean }>;
        }>(`/api/public/doctors/${selectedDoctorId}/slots?date=${appointmentDate}`);
        setSlots(res.slots);
        const firstOpen = res.slots.find((s) => s.available);
        setSelectedSlot(firstOpen ? firstOpen.time_slot : '');
      } catch {
        setSlots([]);
      } finally {
        setSlotsLoading(false);
      }
    };
    loadSlots();
  }, [bookModalOpen, selectedDoctorId, appointmentDate]);

  const openBookWithDoctor = (doc?: Doctor) => {
    if (doc) {
      setSelectedDeptId(String(doc.department_id));
      setSelectedDoctorId(String(doc.id));
    } else if (doctors[0]) {
      setSelectedDeptId(String(doctors[0].department_id));
      setSelectedDoctorId(String(doctors[0].id));
    }
    setBookingStep(registeredAuth ? 2 : 1);
    setPaymentReference('');
    setPaymentConfirmed(false);
    setConfirmedResult(null);
    setBookModalOpen(true);
  };

  const activeBank =
    bankAccounts.find((b) => String(b.id) === selectedBankId) || bankAccounts[0] || null;

  const handleStep1RegisterOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registeredAuth) {
      setBookingStep(2);
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = modalAuthMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        modalAuthMode === 'register'
          ? patientForm
          : { email: patientForm.email, password: patientForm.password };
      const authData = await apiRequest<{
        token: string;
        user: AuthUser;
        doctorProfile: any;
        patientProfile: any;
        hospitalSettings: HospitalSettings;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setAuthToken(authData.token);
      setRegisteredAuth(authData);
      setBookingStep(2);
      onNotify(
        modalAuthMode === 'register'
          ? 'Patient account registered! Now choose your doctor and appointment slot.'
          : 'Signed in! Now choose your appointment slot.'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : modalAuthMode === 'register'
            ? 'Unable to register patient account.'
            : 'Unable to sign in.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitAppointmentBooking = async () => {
    if (!registeredAuth) {
      setBookingStep(1);
      onNotify('Please register or sign in first before booking an appointment.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const depVal = Number(depositAmount) || 0;
      const aptRes = await apiRequest<{ appointment: Appointment }>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: Number(selectedDoctorId),
          department_id: selectedDeptId ? Number(selectedDeptId) : undefined,
          appointment_date: appointmentDate,
          time_slot: selectedSlot,
          reason,
          deposit_amount: depVal,
          payment_method: paymentMethod,
          bank_account_id: activeBank ? activeBank.id : undefined,
          payment_reference: paymentReference.trim(),
        }),
      });

      setConfirmedResult({ authData: registeredAuth, appointment: aptRes.appointment });
      setBookingStep(4);
      onNotify(
        depVal > 0
          ? `Payment of ${sym}${depVal} verified and appointment confirmed.`
          : 'Appointment scheduled successfully.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to complete booking.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStep2BookDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId || !selectedSlot) {
      onNotify('Please select a physician and an open time slot.', 'error');
      return;
    }
    if ((Number(depositAmount) || 0) > 0) {
      setBookingStep(3);
      return;
    }
    await submitAppointmentBooking();
  };

  const handleCompletePaymentStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentMethod !== 'Cash' && !paymentReference.trim()) {
      onNotify('Please enter your UPI / Bank Transaction Reference ID to continue.', 'error');
      return;
    }
    if (!paymentConfirmed) {
      onNotify('Please confirm that you have completed the payment.', 'error');
      return;
    }
    await submitAppointmentBooking();
  };

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    onNotify(`${label} copied to clipboard.`);
  };

  const filteredDoctors = doctors.filter((d) => {
    if (filterDept && String(d.department_id) !== filterDept) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      d.name.toLowerCase().includes(q) ||
      d.specialization.toLowerCase().includes(q) ||
      d.department_name.toLowerCase().includes(q)
    );
  });

  const modalDoctors = selectedDeptId
    ? doctors.filter((d) => String(d.department_id) === selectedDeptId)
    : doctors;

  const selectedDoctorObj = doctors.find((d) => String(d.id) === selectedDoctorId);

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col overflow-x-clip">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-2.5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-8">
        <a href="#top" className="whitespace-nowrap shrink-0">
          <MediCareLogo />
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a
            href="#departments"
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Departments
          </a>
          <a
            href="#specialists"
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Specialists
          </a>
          <button
            type="button"
            onClick={() => openBookWithDoctor()}
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Book Visit
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('register')}
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Patient Sign Up
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => onOpenAuth(needsAdminSetup ? 'setup-admin' : 'login')}
            className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="sm:hidden">{needsAdminSetup ? 'Setup' : 'Sign In'}</span>
            <span className="hidden sm:inline">
              {needsAdminSetup ? 'Admin Setup / Sign In' : 'Sign In'}
            </span>
          </button>
        </div>
      </header>

      {hospitalSettings.announcement_banner && (
        <div className="bg-emerald-50/80 border-b border-emerald-200/80 px-4 sm:px-8 py-2 text-xs text-emerald-900 text-center">
          {hospitalSettings.announcement_banner}
        </div>
      )}

      {/* Hero Split */}
      <section id="top" className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-7 sm:py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          <div className="min-w-0 lg:col-span-6 flex flex-col justify-center">
            <div className="text-xs font-medium text-emerald-700">
              {hospitalSettings.hospital_tagline || 'Clinical Excellence & Compassionate Care'}
            </div>
            <h1 className="mt-2 text-2xl sm:text-4xl font-semibold text-slate-900 tracking-tight text-balance">
              {hospitalSettings.hospital_name}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
              Browse hospital departments, check live physician availability and consultation fees
              in <span className="font-mono font-medium text-slate-900">{sym}</span>, and book
              your outpatient visit directly—or sign in for Doctor, Receptionist, and Admin tools.
            </p>

            <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() =>
                  doctors.length > 0 ? openBookWithDoctor() : onOpenAuth('register')
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Book Appointment</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Staff & Patient Sign In
              </button>
            </div>

            <div className="mt-7 pt-5 border-t border-slate-100 grid grid-cols-3 gap-2.5 sm:gap-4 text-[11px] sm:text-xs">
              <div>
                <div className="font-semibold text-slate-900 font-mono tabular-nums text-sm sm:text-base">
                  {departments.length}
                </div>
                <div className="text-slate-500 mt-0.5 leading-snug">Clinical Departments</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900 font-mono tabular-nums text-sm sm:text-base">
                  {doctors.length}
                </div>
                <div className="text-slate-500 mt-0.5 leading-snug">Active Specialists</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900 font-mono tabular-nums text-sm sm:text-base">
                  {sym} INR
                </div>
                <div className="text-slate-500 mt-0.5 leading-snug">Transparent Billing</div>
              </div>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[200px] sm:min-h-[260px]">
            {!imgError ? (
              <img
                src="/src/assets/images/medicare_hospital_lobby_1796875007401.jpg"
                alt="MediCare hospital atrium and patient lounge"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-sky-50 to-emerald-50 flex items-center justify-center p-8 text-sm text-slate-600">
                {hospitalSettings.hospital_name}
              </div>
            )}
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-10 space-y-12">
        {/* Departments */}
        <section id="departments" className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Hospital Departments</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any department to filter available specialists below.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {departments.map((dep) => (
              <button
                key={dep.id}
                type="button"
                onClick={() => {
                  setFilterDept(String(dep.id));
                  document.getElementById('specialists')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-left bg-white border border-slate-200 hover:border-sky-400 rounded-lg p-5 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-mono text-slate-500">
                    {dep.code} · {dep.floor_wing || 'Main Building'}
                  </div>
                  <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
                <div className="mt-1.5 text-base font-semibold text-slate-900">{dep.name}</div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{dep.description}</p>
                <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                  Lead: <span className="text-slate-800 font-medium">{dep.head_doctor_name || 'TBA'}</span>{' '}
                  · <span className="font-mono tabular-nums">{dep.doctor_count ?? 0}</span> doctors
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Specialists */}
        <section id="specialists" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Medical Specialists</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Consultation fees, schedules, and direct booking.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
              <select
                value={filterDept}
                onChange={(e) => setFilterDept(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search doctor or specialty..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {filteredDoctors.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
              <p className="text-sm font-medium text-slate-900">
                {doctors.length === 0
                  ? 'No physicians have been added yet.'
                  : 'No physicians match your current filter.'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                {needsAdminSetup
                  ? 'Initialize the Hospital Administrator account (with optional sample clinical data) to populate physicians and start scheduling.'
                  : 'Sign in as an Administrator to add physicians or adjust your filter.'}
              </p>
              <button
                type="button"
                onClick={() => onOpenAuth(needsAdminSetup ? 'setup-admin' : 'login')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
              >
                {needsAdminSetup ? 'Initialize Hospital Admin' : 'Sign In'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-mono text-slate-500">
                          {doc.doctor_code} · {doc.department_name}
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-slate-900">{doc.name}</h3>
                        <p className="text-xs text-slate-600">
                          {doc.specialization} · {doc.qualification}
                        </p>
                      </div>
                      <Stethoscope className="w-4 h-4 text-sky-600 shrink-0 mt-1" />
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-slate-500">Consultation Fee</div>
                        <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                          {sym}
                          {doc.consultation_fee.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Availability</div>
                        <div className="mt-0.5">
                          <StatusIndicator status={doc.availability_status} />
                        </div>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openBookWithDoctor(doc)}
                    className="w-full px-3 py-2 text-xs font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700"
                  >
                    Book Appointment
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-5 px-4 sm:px-8 text-xs text-slate-500 text-center sm:text-left">
        <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 break-words">
          <span>
            {hospitalSettings.hospital_name} · {hospitalSettings.hospital_address}
          </span>
          <span>
            {hospitalSettings.hospital_phone} · {hospitalSettings.hospital_email}
          </span>
        </div>
      </footer>

      {/* 4-Step Patient Registration First -> Appointment Booking -> Payment Gate -> Confirmation */}
      <Modal
        open={bookModalOpen}
        onClose={() => {
          if (confirmedResult) {
            setBookModalOpen(false);
            onAuthenticated(confirmedResult.authData);
            return;
          }
          if (registeredAuth) {
            setBookModalOpen(false);
            onAuthenticated(registeredAuth, true);
            return;
          }
          setBookModalOpen(false);
        }}
        title={
          bookingStep === 1
            ? modalAuthMode === 'register'
              ? 'Step 1: Client Registration'
              : 'Step 1: Patient Sign In'
            : bookingStep === 2
              ? 'Step 2: Book Your Appointment'
              : bookingStep === 3
                ? `Step 3: Complete Payment (${sym}${depositAmount})`
                : 'Step 4: Booking Confirmed & Ready'
        }
        subtitle={
          bookingStep === 1
            ? 'Register your patient account first (or sign in) to unlock doctor slot booking.'
            : bookingStep === 2
              ? 'Choose your department, physician, date, time slot, and deposit amount.'
              : bookingStep === 3
                ? 'Pay to the hospital original bank account / UPI below, then enter your transaction reference.'
                : 'Payment verified. Proceed to your patient portal.'
        }
        maxWidth="max-w-2xl"
      >
        {/* 4-Step Progress Bar */}
        <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-medium">
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 1
                ? 'bg-sky-50 border-sky-300 text-sky-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            1. Register
          </div>
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 2
                ? 'bg-sky-50 border-sky-300 text-sky-900'
                : bookingStep > 2
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            2. Book Visit
          </div>
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 3
                ? 'bg-sky-50 border-sky-300 text-sky-900'
                : bookingStep === 4
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            3. Pay Amount
          </div>
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 4
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            4. Confirmed
          </div>
        </div>

        {bookingStep === 1 && (
          <form onSubmit={handleStep1RegisterOrLogin} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <span className="text-slate-600">
                {modalAuthMode === 'register'
                  ? 'Already registered as a patient?'
                  : 'New patient? Create your account first.'}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setModalAuthMode(modalAuthMode === 'register' ? 'login' : 'register')
                  }
                  className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline whitespace-nowrap"
                >
                  {modalAuthMode === 'register' ? (
                    <>
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In Instead</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>New Patient Register</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {modalAuthMode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={patientForm.name}
                    onChange={(e) => setPatientForm({ ...patientForm, name: e.target.value })}
                    placeholder="Priya Sharma"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={patientForm.phone}
                    onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={patientForm.email}
                  onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })}
                  placeholder="patient@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {modalAuthMode === 'register' ? 'Portal Password (8+ chars)' : 'Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={modalAuthMode === 'register' ? 8 : undefined}
                  value={patientForm.password}
                  onChange={(e) => setPatientForm({ ...patientForm, password: e.target.value })}
                  placeholder={modalAuthMode === 'register' ? 'Min. 8 characters' : 'Enter password'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBookModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg text-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
              >
                <span>
                  {submitting
                    ? modalAuthMode === 'register'
                      ? 'Registering...'
                      : 'Signing In...'
                    : modalAuthMode === 'register'
                      ? 'Register & Continue to Booking'
                      : 'Sign In & Continue to Booking'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </form>
        )}

        {bookingStep === 2 && (
          <form onSubmit={handleStep2BookDetails} className="space-y-4">
            {registeredAuth && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-emerald-900">
                <div className="min-w-0 break-words">
                  Registered Patient: <strong>{registeredAuth.user.name}</strong>{' '}
                  <span className="font-mono text-[11px] break-all">({registeredAuth.user.email})</span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 shrink-0">Verified</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={selectedDeptId}
                  onChange={(e) => {
                    setSelectedDeptId(e.target.value);
                    setSelectedDoctorId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Physician</label>
                <select
                  required
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select doctor...</option>
                  {modalDoctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name} — {doc.specialization} ({sym}
                      {doc.consultation_fee})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Appointment Date
              </label>
              <input
                type="date"
                required
                min={new Date().toISOString().slice(0, 10)}
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Available Time Slots
              </label>
              {!selectedDoctorId ? (
                <p className="text-xs text-slate-500">Select a physician to view available slots.</p>
              ) : slotsLoading ? (
                <p className="text-xs text-slate-500">Checking live schedule...</p>
              ) : (
                <div className="grid grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-4 gap-2">
                  {slots.map((slot) => (
                    <button
                      key={slot.time_slot}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setSelectedSlot(slot.time_slot)}
                      className={`py-2 px-2 text-xs font-mono rounded-md border transition-colors whitespace-nowrap ${
                        !slot.available
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
                          : selectedSlot === slot.time_slot
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-sky-500'
                      }`}
                    >
                      {slot.time_slot}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason for Visit
              </label>
              <textarea
                required
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Symptoms or consultation purpose..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Partial Payment / Advance Consultation Deposit */}
            <div className="p-3.5 bg-sky-50/70 border border-sky-100 rounded-lg space-y-3">
              <div className="flex items-start sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-800">
                    Advance Consultation Deposit
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Pay {sym}100 partial deposit or full consultation fee in Step 2 to confirm booking.
                  </p>
                </div>
                {selectedDoctorObj && (
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Doctor Fee
                    </div>
                    <div className="text-xs font-bold text-slate-700">
                      {sym}
                      {selectedDoctorObj.consultation_fee}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Deposit Amount ({sym})
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">
                      {sym}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      max={selectedDoctorObj ? selectedDoctorObj.consultation_fee : undefined}
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder="100"
                      className="w-full pl-7 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setDepositAmount('100')}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                        depositAmount === '100'
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {sym}100 (Partial)
                    </button>
                    {selectedDoctorObj && selectedDoctorObj.consultation_fee > 0 && (
                      <button
                        type="button"
                        onClick={() => setDepositAmount(String(selectedDoctorObj.consultation_fee))}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                          depositAmount === String(selectedDoctorObj.consultation_fee)
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {sym}
                        {selectedDoctorObj.consultation_fee} (Full)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDepositAmount('0')}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                        depositAmount === '0'
                          ? 'bg-slate-700 text-white border-slate-700'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      Pay at Clinic
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    disabled={Number(depositAmount) <= 0}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="UPI">UPI / QR (GPay, PhonePe, Paytm)</option>
                    <option value="Bank Transfer">Bank Transfer (IMPS / NEFT)</option>
                    <option value="Card">Debit / Credit Card</option>
                    <option value="Cash">Cash at Counter</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {Number(depositAmount) > 0 ? (
                      selectedDoctorObj && Number(depositAmount) < selectedDoctorObj.consultation_fee ? (
                        <span className="text-amber-700 font-medium">
                          Partial advance: {sym}
                          {depositAmount}. Remaining due: {sym}
                          {Math.max(0, selectedDoctorObj.consultation_fee - Number(depositAmount))}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">
                          Advance deposit of {sym}
                          {depositAmount} will be collected in Step 2.
                        </span>
                      )
                    ) : (
                      <span>No upfront deposit — settle bill at clinic.</span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (registeredAuth) {
                    setBookModalOpen(false);
                    onAuthenticated(registeredAuth, true);
                  } else {
                    setBookModalOpen(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg text-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
              >
                {Number(depositAmount) > 0 ? (
                  <>
                    <span>Proceed to Pay {sym}{depositAmount}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <span>{submitting ? 'Booking...' : 'Book Appointment'}</span>
                )}
              </button>
            </div>
          </form>
        )}

        {bookingStep === 3 && (
          <form onSubmit={handleCompletePaymentStep} className="space-y-4">
            <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">Consultation Deposit Due Now</div>
                <div className="text-xl font-bold text-slate-900 font-mono">
                  {sym}
                  {Number(depositAmount).toFixed(2)}
                </div>
                {selectedDoctorObj && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {selectedDoctorObj.name} · {appointmentDate} at {selectedSlot}
                  </div>
                )}
              </div>
              <div className="sm:text-right">
                <div className="text-xs font-medium text-slate-700">{paymentMethod}</div>
                {selectedDoctorObj && Number(depositAmount) < selectedDoctorObj.consultation_fee && (
                  <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                    Balance at clinic: {sym}
                    {Math.max(0, selectedDoctorObj.consultation_fee - Number(depositAmount))}
                  </div>
                )}
              </div>
            </div>

            {/* Original Hospital Bank Account Selection & Remittance Details */}
            {bankAccounts.length > 0 && (
              <div className="p-4 bg-sky-50/70 border border-sky-200 rounded-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Landmark className="w-4 h-4 text-sky-700" />
                    <span>Original Hospital Bank Account</span>
                  </div>
                  {bankAccounts.length > 1 && (
                    <select
                      value={selectedBankId}
                      onChange={(e) => setSelectedBankId(e.target.value)}
                      className="px-2.5 py-1 text-xs border border-sky-200 rounded bg-white text-slate-800"
                    >
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.bank_name} ({acc.account_code})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {activeBank && (
                  <div className="bg-white border border-sky-100 rounded-md p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-500">Bank Name & Branch</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {activeBank.bank_name}
                      </div>
                      <div className="text-[11px] text-slate-500">{activeBank.branch_name}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Account Holder</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {activeBank.account_holder}
                      </div>
                      <div className="text-[11px] text-slate-500">{activeBank.account_type}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Account Number</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono font-semibold text-slate-900 select-all break-all">
                          {activeBank.account_number || activeBank.masked_account_number}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              activeBank.account_number || activeBank.masked_account_number,
                              'Account number'
                            )
                          }
                          className="text-sky-700 hover:text-sky-900 shrink-0"
                          title="Copy account number"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">IFSC Code</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono font-semibold text-slate-900 select-all break-all">
                          {activeBank.routing_or_ifsc || activeBank.masked_routing_or_ifsc}
                        </span>
                        {activeBank.routing_or_ifsc && (
                          <button
                            type="button"
                            onClick={() => copyText(activeBank.routing_or_ifsc || '', 'IFSC Code')}
                            className="text-sky-700 hover:text-sky-900 shrink-0"
                            title="Copy IFSC code"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {activeBank.upi_id && (
                      <div className="sm:col-span-2 pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-slate-500">Official Hospital UPI ID: </span>
                          <span className="font-mono font-semibold text-sky-800 select-all break-all">
                            {activeBank.upi_id}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyText(activeBank.upi_id || '', 'UPI ID')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 rounded bg-slate-50 hover:bg-slate-100 text-slate-700"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copy UPI</span>
                          </button>
                          <a
                            href={`upi://pay?pa=${encodeURIComponent(activeBank.upi_id)}&pn=${encodeURIComponent(activeBank.account_holder)}&am=${Number(depositAmount)}&cu=INR&tn=${encodeURIComponent('Hospital Consultation Deposit')}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-sky-600 text-white rounded hover:bg-sky-700"
                          >
                            Pay {sym}{depositAmount} via UPI App
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {paymentMethod === 'Cash'
                    ? 'Cash Receipt / Counter Reference (Optional)'
                    : 'Payment Transaction ID / UTR Reference Number *'}
                </label>
                <input
                  type="text"
                  required={paymentMethod !== 'Cash'}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. UPI428910442190 or TXN-984512"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg cursor-pointer text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={paymentConfirmed}
                  onChange={(e) => setPaymentConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-sky-600"
                />
                <span>
                  I confirm that I have paid{' '}
                  <strong className="font-mono">
                    {sym}
                    {depositAmount}
                  </strong>{' '}
                  to{' '}
                  <strong>{activeBank?.account_holder || hospitalSettings.hospital_name}</strong>{' '}
                  and want to proceed to confirm my appointment.
                </span>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBookingStep(2)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Booking</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                <span>{submitting ? 'Verifying...' : 'Verify Payment & Confirm Appointment'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {bookingStep === 4 && confirmedResult && (
          <div className="space-y-4">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-emerald-950">
                  Payment Recorded & Appointment {confirmedResult.appointment.status}
                </h4>
                <p className="text-xs text-emerald-800 mt-1">
                  Your booking is confirmed. You can now proceed to your patient portal to view
                  your appointment, download your receipt PDF, or track your consultation.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Appointment ID</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {confirmedResult.appointment.appointment_code}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Doctor & Schedule</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {confirmedResult.appointment.doctor_name}
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  {confirmedResult.appointment.appointment_date} ·{' '}
                  {confirmedResult.appointment.time_slot}
                </div>
              </div>
              {confirmedResult.appointment.bill_code && (
                <>
                  <div>
                    <div className="text-slate-500">Invoice & Payment Status</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {confirmedResult.appointment.bill_code} ·{' '}
                      {confirmedResult.appointment.bill_payment_status}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Paid / Total</div>
                    <div className="font-mono font-semibold text-emerald-700 mt-0.5">
                      {sym}
                      {confirmedResult.appointment.bill_paid_amount} / {sym}
                      {confirmedResult.appointment.bill_total_amount}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  const data = confirmedResult.authData;
                  setBookModalOpen(false);
                  onAuthenticated(data);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
              >
                <span>Start Next Step: Go to Patient Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
