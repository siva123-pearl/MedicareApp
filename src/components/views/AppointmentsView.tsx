import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileText,
  Landmark,
  Search,
} from 'lucide-react';
import { apiRequest, downloadAuthorizedPdf } from '../../lib/api';
import type {
  Appointment,
  AuthUser,
  BankAccount,
  Department,
  Doctor,
  HospitalSettings,
  Patient,
} from '../../types/medicare';
import { EmptyState, Modal, StatusIndicator, TableSkeleton } from '../ui/Primitives';

interface AppointmentsViewProps {
  user: AuthUser;
  hospitalSettings: HospitalSettings;
  bookModalOpen: boolean;
  preselectedDoctorId: number | null;
  onOpenBookModal: (doctorId?: number) => void;
  onCloseBookModal: () => void;
  onCreateBillForAppointment: (appointment: Appointment) => void;
  onRegisterNewPatient?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AppointmentsView({
  user,
  hospitalSettings,
  bookModalOpen,
  preselectedDoctorId,
  onOpenBookModal,
  onCloseBookModal,
  onCreateBillForAppointment,
  onRegisterNewPatient,
  onNotify,
}: AppointmentsViewProps) {
  const sym = hospitalSettings.currency_symbol || '₹';
  const [loading, setLoading] = useState(true);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  // Booking form state
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [appointmentDate, setAppointmentDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [slots, setSlots] = useState<Array<{ time_slot: string; available: boolean }>>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [reason, setReason] = useState('');
  const [depositAmount, setDepositAmount] = useState<string>('100');
  const [paymentMethod, setPaymentMethod] = useState<string>('UPI');
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [paymentConfirmed, setPaymentConfirmed] = useState<boolean>(false);
  const [bookingStep, setBookingStep] = useState<1 | 2 | 3>(1);
  const [confirmedAppt, setConfirmedAppt] = useState<Appointment | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Settle Pending/Partial Payment modal for existing appointment
  const [payingAppt, setPayingAppt] = useState<Appointment | null>(null);
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleMethod, setSettleMethod] = useState<string>('UPI');
  const [settleRef, setSettleRef] = useState<string>('');
  const [settleBankId, setSettleBankId] = useState<string>('');
  const [settleConfirmed, setSettleConfirmed] = useState<boolean>(false);

  // Doctor / Detail clinical notes modal
  const [activeAppt, setActiveAppt] = useState<Appointment | null>(null);
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [prescription, setPrescription] = useState('');
  const [nextStatus, setNextStatus] = useState<Appointment['status']>('Completed');

  const fetchAppointments = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (statusFilter !== 'All') q.set('status', statusFilter);
      if (search.trim()) q.set('search', search.trim());
      const res = await apiRequest<{ appointments: Appointment[] }>(
        `/api/appointments?${q.toString()}`
      );
      setAppointments(res.appointments);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load appointments.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAppointments();
  }, [statusFilter]);

  useEffect(() => {
    if (user.role === 'doctor') return;
    apiRequest<{ bankAccounts: BankAccount[] }>('/api/bank-accounts')
      .then((res) => {
        setBankAccounts(res.bankAccounts);
        if (res.bankAccounts[0]) {
          setSelectedBankId((prev) => prev || String(res.bankAccounts[0].id));
          setSettleBankId((prev) => prev || String(res.bankAccounts[0].id));
        }
      })
      .catch(() => {});
  }, [user.role]);

  useEffect(() => {
    if (!bookModalOpen) return;
    setBookingStep(1);
    setPaymentReference('');
    setPaymentConfirmed(false);
    setConfirmedAppt(null);
    const loadRefs = async () => {
      try {
        const [deptRes, docRes] = await Promise.all([
          apiRequest<{ departments: Department[] }>('/api/departments'),
          apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
        ]);
        setDepartments(deptRes.departments);
        setDoctors(docRes.doctors);

        if (preselectedDoctorId) {
          const doc = docRes.doctors.find((d) => d.id === preselectedDoctorId);
          if (doc) {
            setSelectedDeptId(String(doc.department_id));
            setSelectedDoctorId(String(doc.id));
          }
        }

        if (user.role === 'admin' || user.role === 'receptionist') {
          const patRes = await apiRequest<{ patients: Patient[] }>('/api/patients');
          setPatients(patRes.patients);
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to load booking options.', 'error');
      }
    };
    loadRefs();
  }, [bookModalOpen, preselectedDoctorId, user.role]);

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
        }>(`/api/doctors/${selectedDoctorId}/slots?date=${appointmentDate}`);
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

  const filteredDoctors = selectedDeptId
    ? doctors.filter((d) => String(d.department_id) === selectedDeptId)
    : doctors;

  const selectedDoctorObj = doctors.find((d) => String(d.id) === selectedDoctorId);
  const activeBank =
    bankAccounts.find((b) => String(b.id) === selectedBankId) || bankAccounts[0] || null;
  const activeSettleBank =
    bankAccounts.find((b) => String(b.id) === settleBankId) || bankAccounts[0] || null;

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    onNotify(`${label} copied to clipboard.`);
  };

  const executeBooking = async () => {
    setSubmitting(true);
    try {
      const depositNum = Number(depositAmount) || 0;
      const res = await apiRequest<{ appointment: Appointment }>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: user.role === 'patient' ? undefined : Number(selectedPatientId),
          doctor_id: Number(selectedDoctorId),
          department_id: selectedDeptId ? Number(selectedDeptId) : undefined,
          appointment_date: appointmentDate,
          time_slot: selectedSlot,
          reason,
          deposit_amount: depositNum,
          payment_method: paymentMethod,
          bank_account_id: activeBank ? activeBank.id : undefined,
          payment_reference: paymentReference.trim(),
        }),
      });
      onNotify(
        depositNum > 0
          ? `Payment of ${sym}${depositNum} verified & appointment confirmed.`
          : 'Appointment scheduled successfully.'
      );
      setReason('');
      setConfirmedAppt(res.appointment);
      setBookingStep(3);
      fetchAppointments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to book appointment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId || !selectedSlot) {
      onNotify('Please select a physician and an available time slot.', 'error');
      return;
    }
    if ((Number(depositAmount) || 0) > 0) {
      setBookingStep(2);
      return;
    }
    await executeBooking();
  };

  const handleStep2PaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentMethod !== 'Cash' && !paymentReference.trim()) {
      onNotify('Please enter your UPI / Bank Transaction Reference ID to continue.', 'error');
      return;
    }
    if (!paymentConfirmed) {
      onNotify('Please confirm that you have paid the amount before continuing.', 'error');
      return;
    }
    await executeBooking();
  };

  const handleSettleExistingBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingAppt || !payingAppt.bill_id) return;
    if (settleMethod !== 'Cash' && !settleRef.trim()) {
      onNotify('Please enter your Transaction / UTR Reference Number.', 'error');
      return;
    }
    if (!settleConfirmed) {
      onNotify('Please confirm that you have completed the payment.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/bills/${payingAppt.bill_id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(settleAmount),
          payment_method: settleMethod,
          payment_reference: settleRef.trim(),
          bank_account_id: activeSettleBank ? activeSettleBank.id : undefined,
        }),
      });
      onNotify(`Payment of ${sym}${settleAmount} received. Next step unlocked!`);
      setPayingAppt(null);
      setSettleRef('');
      setSettleConfirmed(false);
      fetchAppointments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (aptId: number, status: Appointment['status']) => {
    try {
      await apiRequest(`/api/appointments/${aptId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify(`Appointment marked as ${status}.`);
      fetchAppointments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleSaveClinicalNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAppt) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/appointments/${activeAppt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          clinical_notes: clinicalNotes,
          prescription,
        }),
      });
      onNotify('Consultation record saved.');
      setActiveAppt(null);
      fetchAppointments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save consultation notes.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const canBook = user.role === 'patient' || user.role === 'receptionist' || user.role === 'admin';
  const displayedAppointments = appointments.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.appointment_code.toLowerCase().includes(q) ||
      a.patient_name.toLowerCase().includes(q) ||
      a.doctor_name.toLowerCase().includes(q) ||
      a.department_name.toLowerCase().includes(q) ||
      a.reason.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {['All', 'Pending', 'Confirmed', 'Completed', 'Cancelled'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, code..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </div>
          {canBook && (
            <button
              type="button"
              onClick={() => onOpenBookModal()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Book Appointment</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : displayedAppointments.length === 0 ? (
        <EmptyState
          title="No appointments found"
          description="No appointments match the current status filter or search term."
          actionLabel={canBook ? 'Book Appointment' : undefined}
          onAction={canBook ? () => onOpenBookModal() : undefined}
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="md:hidden space-y-3">
            {displayedAppointments.map((apt) => (
              <div
                key={apt.id}
                className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900">
                      {apt.appointment_code}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                      {apt.patient_name}
                    </div>
                    <div className="text-xs font-mono text-slate-500">{apt.patient_code}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusIndicator status={apt.status} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div className="min-w-0">
                    <div className="text-slate-400">Physician</div>
                    <div className="font-medium text-slate-900 break-words">{apt.doctor_name}</div>
                    <div className="text-slate-500 break-words">{apt.department_name}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-slate-400">Schedule</div>
                    <div className="font-mono text-slate-700 tabular-nums">
                      {apt.appointment_date}
                    </div>
                    <div className="font-mono text-slate-500 tabular-nums">{apt.time_slot}</div>
                  </div>
                </div>

                {apt.reason && (
                  <div className="text-xs text-slate-600 bg-slate-50 rounded-md px-2.5 py-1.5">
                    {apt.reason}
                  </div>
                )}

                {apt.bill_payment_status && (
                  <div className="text-xs font-mono">
                    {apt.bill_payment_status === 'Paid' ? (
                      <span className="text-emerald-700 font-medium">
                        Paid {sym}
                        {apt.bill_paid_amount}
                      </span>
                    ) : apt.bill_payment_status === 'Partially Paid' ? (
                      <span className="text-amber-700 font-medium">
                        Partially Paid ({sym}
                        {apt.bill_paid_amount} of {sym}
                        {apt.bill_total_amount})
                      </span>
                    ) : (
                      <span className="text-rose-700">Payment Unpaid</span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  {canBook &&
                    apt.status !== 'Cancelled' &&
                    apt.bill_id &&
                    apt.bill_payment_status !== 'Paid' && (
                      <button
                        type="button"
                        onClick={() => {
                          const remaining = Math.max(
                            0,
                            Math.round(
                              ((apt.bill_total_amount || 0) - (apt.bill_paid_amount || 0)) * 100
                            ) / 100
                          );
                          setPayingAppt(apt);
                          setSettleAmount(String(remaining));
                          setSettleMethod('UPI');
                          setSettleRef('');
                          setSettleConfirmed(false);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>Pay Balance</span>
                      </button>
                    )}

                  {(user.role === 'receptionist' || user.role === 'admin' || user.role === 'doctor') &&
                    apt.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(apt.id, 'Confirmed')}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                      >
                        Confirm
                      </button>
                    )}

                  {user.role === 'doctor' && apt.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAppt(apt);
                        setClinicalNotes(apt.clinical_notes || '');
                        setPrescription(apt.prescription || '');
                        setNextStatus(apt.status === 'Completed' ? 'Completed' : 'Completed');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Consult</span>
                    </button>
                  )}

                  {user.role === 'patient' && (apt.clinical_notes || apt.prescription) && (
                    <button
                      type="button"
                      onClick={() => setActiveAppt(apt)}
                      className="px-3 py-1.5 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                    >
                      Visit Summary
                    </button>
                  )}

                  {(user.role === 'receptionist' || user.role === 'admin') &&
                    apt.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => onCreateBillForAppointment(apt)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                      >
                        Bill
                      </button>
                    )}

                  {(apt.status === 'Pending' || apt.status === 'Confirmed') && (
                    <button
                      type="button"
                      onClick={() => handleStatusUpdate(apt.id, 'Cancelled')}
                      className="px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Appointment</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Physician & Dept</th>
                  <th className="py-3 px-4">Date & Slot</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedAppointments.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-medium text-slate-900">
                        {apt.appointment_code}
                      </div>
                      <div className="text-xs text-slate-500 max-w-[200px] truncate">
                        {apt.reason}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{apt.patient_name}</div>
                      <div className="text-xs font-mono text-slate-500">{apt.patient_code}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900">{apt.doctor_name}</div>
                      <div className="text-xs text-slate-500">{apt.department_name}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {apt.appointment_date} · {apt.time_slot}
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={apt.status} />
                      {apt.bill_payment_status && (
                        <div className="mt-1 text-[11px] text-slate-500 font-mono">
                          {apt.bill_payment_status === 'Paid' ? (
                            <span className="text-emerald-700 font-medium">Paid {sym}{apt.bill_paid_amount}</span>
                          ) : apt.bill_payment_status === 'Partially Paid' ? (
                            <span className="text-amber-700 font-medium">Partially Paid ({sym}{apt.bill_paid_amount} of {sym}{apt.bill_total_amount})</span>
                          ) : (
                            <span className="text-rose-700">Unpaid</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        {canBook &&
                          apt.status !== 'Cancelled' &&
                          apt.bill_id &&
                          apt.bill_payment_status !== 'Paid' && (
                            <button
                              type="button"
                              onClick={() => {
                                const remaining = Math.max(
                                  0,
                                  Math.round(
                                    ((apt.bill_total_amount || 0) - (apt.bill_paid_amount || 0)) * 100
                                  ) / 100
                                );
                                setPayingAppt(apt);
                                setSettleAmount(String(remaining));
                                setSettleMethod('UPI');
                                setSettleRef('');
                                setSettleConfirmed(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>Pay Balance</span>
                            </button>
                          )}

                        {(user.role === 'receptionist' || user.role === 'admin' || user.role === 'doctor') &&
                          apt.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => handleStatusUpdate(apt.id, 'Confirmed')}
                              className="px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                            >
                              Confirm
                            </button>
                          )}

                        {user.role === 'doctor' && apt.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveAppt(apt);
                              setClinicalNotes(apt.clinical_notes || '');
                              setPrescription(apt.prescription || '');
                              setNextStatus(apt.status === 'Completed' ? 'Completed' : 'Completed');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Consult</span>
                          </button>
                        )}

                        {user.role === 'patient' && (apt.clinical_notes || apt.prescription) && (
                          <button
                            type="button"
                            onClick={() => setActiveAppt(apt)}
                            className="px-2.5 py-1 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                          >
                            Visit Summary
                          </button>
                        )}

                        {(user.role === 'receptionist' || user.role === 'admin') &&
                          apt.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => onCreateBillForAppointment(apt)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              Bill
                            </button>
                          )}

                        {(apt.status === 'Pending' || apt.status === 'Confirmed') && (
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(apt.id, 'Cancelled')}
                            className="px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Multi-Step Book Appointment & Payment Gate Modal */}
      <Modal
        open={bookModalOpen}
        onClose={onCloseBookModal}
        title={
          bookingStep === 1
            ? 'Step 1: Schedule Appointment'
            : bookingStep === 2
              ? `Step 2: Pay Consultation Deposit (${sym}${depositAmount})`
              : 'Step 3: Booking & Payment Confirmed'
        }
        subtitle={
          bookingStep === 1
            ? 'Select doctor, slot, and payment option to continue.'
            : bookingStep === 2
              ? 'Pay to the hospital original bank account / UPI below to proceed to the next step.'
              : 'Payment recorded and appointment ready for consultation.'
        }
        maxWidth="max-w-2xl"
      >
        {/* Step Indicator */}
        <div className="mb-4 grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 text-[11px] font-medium">
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 1
                ? 'bg-sky-50 border-sky-300 text-sky-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            1. Slot & Details
          </div>
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 2
                ? 'bg-sky-50 border-sky-300 text-sky-900'
                : bookingStep === 3
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            2. Pay Amount
          </div>
          <div
            className={`px-2.5 py-2 rounded-md border ${
              bookingStep === 3
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            3. Next Step Ready
          </div>
        </div>

        {bookingStep === 1 && (
          <form onSubmit={handleStep1Submit} className="space-y-4">
            {user.role !== 'patient' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">Patient</label>
                  {onRegisterNewPatient && (
                    <button
                      type="button"
                      onClick={onRegisterNewPatient}
                      className="text-xs font-medium text-sky-700 hover:underline"
                    >
                      + Register New Patient
                    </button>
                  )}
                </div>
                <select
                  required
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.patient_code})
                    </option>
                  ))}
                </select>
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
                  {filteredDoctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name} — {doc.specialization} ({sym}
                      {doc.consultation_fee})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedDoctorObj && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {selectedDoctorObj.department_name} · Fee:{' '}
                  <strong className="font-mono text-slate-900">
                    {sym}
                    {selectedDoctorObj.consultation_fee.toFixed(2)}
                  </strong>
                </span>
                <StatusIndicator status={selectedDoctorObj.availability_status} />
              </div>
            )}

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
                <p className="text-xs text-slate-500">Select a physician to inspect open slots.</p>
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
                placeholder="Symptoms, check-up, or follow-up details..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Partial Payment / Advance Consultation Deposit */}
            <div className="p-3.5 bg-sky-50/70 border border-sky-100 rounded-lg space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-800">
                    Advance Consultation Deposit
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Pay {sym}100 partial deposit or full consultation fee in Step 2; balance due at clinic.
                  </p>
                </div>
                {selectedDoctorObj && (
                  <div className="sm:text-right">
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
                          {depositAmount} will be paid in Step 2.
                        </span>
                      )
                    ) : (
                      <span>No upfront deposit — settle bill at clinic.</span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseBookModal}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
              >
                {Number(depositAmount) > 0 ? (
                  <>
                    <span>Proceed to Pay {sym}{depositAmount}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <span>{submitting ? 'Scheduling...' : 'Confirm Appointment'}</span>
                )}
              </button>
            </div>
          </form>
        )}

        {bookingStep === 2 && (
          <form onSubmit={handleStep2PaymentSubmit} className="space-y-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">Deposit Amount Due Now</div>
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
                      <div className="font-semibold text-slate-900 mt-0.5">{activeBank.bank_name}</div>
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
                  and want to confirm this appointment.
                </span>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBookingStep(1)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                <span>{submitting ? 'Confirming...' : 'Verify Payment & Confirm Appointment'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {bookingStep === 3 && confirmedAppt && (
          <div className="space-y-4">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-emerald-950">
                  Booking {confirmedAppt.status} — Ready for Next Step
                </h4>
                <p className="text-xs text-emerald-800 mt-1">
                  Your appointment has been scheduled and confirmed. You can download your receipt
                  or return to your appointment schedule.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Appointment ID</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {confirmedAppt.appointment_code}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Physician & Slot</div>
                <div className="font-medium text-slate-900 mt-0.5">{confirmedAppt.doctor_name}</div>
                <div className="font-mono text-[11px] text-slate-600">
                  {confirmedAppt.appointment_date} · {confirmedAppt.time_slot}
                </div>
              </div>
              {confirmedAppt.bill_code && (
                <>
                  <div>
                    <div className="text-slate-500">Invoice & Status</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {confirmedAppt.bill_code} · {confirmedAppt.bill_payment_status}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Paid / Total</div>
                    <div className="font-mono font-semibold text-emerald-700 mt-0.5">
                      {sym}
                      {confirmedAppt.bill_paid_amount} / {sym}
                      {confirmedAppt.bill_total_amount}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-2">
              {confirmedAppt.bill_id ? (
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthorizedPdf(
                      `/api/bills/${confirmedAppt.bill_id}/invoice`,
                      `MediCare-Invoice-${confirmedAppt.bill_code}.pdf`
                    ).catch((e) => onNotify(e.message, 'error'))
                  }
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-sky-700 border border-sky-200 rounded-lg hover:bg-sky-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Receipt PDF</span>
                </button>
              ) : (
                <span className="hidden sm:inline" />
              )}
              <button
                type="button"
                onClick={onCloseBookModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
              >
                <span>Continue to Appointments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Settle Balance / Pay Pending Appointment Modal */}
      <Modal
        open={Boolean(payingAppt)}
        onClose={() => setPayingAppt(null)}
        title={`Complete Payment — ${payingAppt?.bill_code || payingAppt?.appointment_code}`}
        subtitle={`Pay remaining balance to ${hospitalSettings.hospital_name} and unlock next step.`}
        maxWidth="max-w-xl"
      >
        {payingAppt && (
          <form onSubmit={handleSettleExistingBill} className="space-y-4">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <div className="text-slate-500">Appointment</div>
                <div className="font-semibold text-slate-900">
                  {payingAppt.doctor_name} · {payingAppt.appointment_date} {payingAppt.time_slot}
                </div>
              </div>
              <div className="sm:text-right font-mono">
                <div className="text-slate-500">
                  Paid: {sym}
                  {payingAppt.bill_paid_amount || 0} / {sym}
                  {payingAppt.bill_total_amount || 0}
                </div>
                <div className="text-sm font-bold text-amber-700">
                  Due: {sym}
                  {Math.max(
                    0,
                    Math.round(
                      ((payingAppt.bill_total_amount || 0) - (payingAppt.bill_paid_amount || 0)) *
                        100
                    ) / 100
                  )}
                </div>
              </div>
            </div>

            {bankAccounts.length > 0 && (
              <div className="p-3.5 bg-sky-50/70 border border-sky-200 rounded-lg space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-sky-700" />
                    <span>Hospital Bank Account</span>
                  </span>
                  {bankAccounts.length > 1 && (
                    <select
                      value={settleBankId}
                      onChange={(e) => setSettleBankId(e.target.value)}
                      className="px-2 py-1 text-xs border border-sky-200 rounded bg-white"
                    >
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.bank_name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {activeSettleBank && (
                  <div className="bg-white border border-sky-100 rounded p-2.5 space-y-1.5 font-mono text-[11px]">
                    <div>
                      <span className="text-slate-500 font-sans">Bank: </span>
                      <span className="font-semibold text-slate-900">
                        {activeSettleBank.bank_name} ({activeSettleBank.account_holder})
                      </span>
                    </div>
                    <div className="break-all">
                      <span className="text-slate-500 font-sans">A/C: </span>
                      <span className="font-semibold select-all">
                        {activeSettleBank.account_number || activeSettleBank.masked_account_number}
                      </span>{' '}
                      · <span className="text-slate-500 font-sans">IFSC: </span>
                      <span className="font-semibold select-all">
                        {activeSettleBank.routing_or_ifsc || activeSettleBank.masked_routing_or_ifsc}
                      </span>
                    </div>
                    {activeSettleBank.upi_id && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                        <span className="break-all">
                          <span className="text-slate-500 font-sans">UPI ID: </span>
                          <span className="font-semibold text-sky-800 select-all">
                            {activeSettleBank.upi_id}
                          </span>
                        </span>
                        <a
                          href={`upi://pay?pa=${encodeURIComponent(activeSettleBank.upi_id)}&pn=${encodeURIComponent(activeSettleBank.account_holder)}&am=${Number(settleAmount) || 0}&cu=INR&tn=${encodeURIComponent(payingAppt.bill_code || 'Invoice Payment')}`}
                          className="font-sans inline-flex items-center justify-center px-2.5 py-1 bg-sky-600 text-white rounded text-[11px] hover:bg-sky-700 whitespace-nowrap w-fit"
                        >
                          Pay via UPI App
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Amount to Pay ({sym})
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  max={Math.max(
                    1,
                    (payingAppt.bill_total_amount || 0) - (payingAppt.bill_paid_amount || 0)
                  )}
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="UPI">UPI / QR</option>
                  <option value="Bank Transfer">Bank Transfer (IMPS / NEFT)</option>
                  <option value="Card">Debit / Credit Card</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {settleMethod === 'Cash'
                  ? 'Receipt Reference (Optional)'
                  : 'Transaction ID / UTR Reference Number *'}
              </label>
              <input
                type="text"
                required={settleMethod !== 'Cash'}
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                placeholder="e.g. UPI428910442190"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg cursor-pointer text-xs text-slate-800">
              <input
                type="checkbox"
                checked={settleConfirmed}
                onChange={(e) => setSettleConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <span>
                I confirm that I have completed the payment of{' '}
                <strong className="font-mono">
                  {sym}
                  {settleAmount}
                </strong>{' '}
                to proceed.
              </span>
            </label>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingAppt(null)}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Payment & Continue'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Doctor Consultation / Patient Visit Summary Modal */}
      <Modal
        open={Boolean(activeAppt)}
        onClose={() => setActiveAppt(null)}
        title={
          user.role === 'doctor'
            ? `Clinical Consultation — ${activeAppt?.appointment_code}`
            : `Visit Summary — ${activeAppt?.appointment_code}`
        }
        subtitle={`${activeAppt?.patient_name} · ${activeAppt?.appointment_date} ${activeAppt?.time_slot}`}
      >
        {activeAppt && user.role === 'doctor' ? (
          <form onSubmit={handleSaveClinicalNotes} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div>
                <span className="font-medium text-slate-700">Reason:</span> {activeAppt.reason}
              </div>
              <div>
                <span className="font-medium text-slate-700">Allergies:</span>{' '}
                {activeAppt.allergies || 'None recorded'}
              </div>
              {activeAppt.medical_notes && (
                <div>
                  <span className="font-medium text-slate-700">Patient History:</span>{' '}
                  {activeAppt.medical_notes}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Appointment Outcome Status
              </label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as Appointment['status'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Confirmed">Confirmed</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Clinical Findings & Diagnosis Notes
              </label>
              <textarea
                rows={3}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Examination findings, vitals, diagnosis..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prescription & Follow-Up Plan
              </label>
              <textarea
                rows={3}
                value={prescription}
                onChange={(e) => setPrescription(e.target.value)}
                placeholder="Medications, dosage, and follow-up instructions..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveAppt(null)}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Clinical Record'}
              </button>
            </div>
          </form>
        ) : (
          activeAppt && (
            <div className="space-y-4 text-sm">
              <div>
                <div className="text-xs font-medium text-slate-500">Physician</div>
                <div className="text-slate-900 font-medium">
                  {activeAppt.doctor_name} ({activeAppt.department_name})
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">Clinical Notes</div>
                <div className="mt-1 p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                  {activeAppt.clinical_notes || 'No clinical notes recorded.'}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">Prescription</div>
                <div className="mt-1 p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg text-slate-800">
                  {activeAppt.prescription || 'No prescription recorded.'}
                </div>
              </div>
            </div>
          )
        )}
      </Modal>
    </div>
  );
}
