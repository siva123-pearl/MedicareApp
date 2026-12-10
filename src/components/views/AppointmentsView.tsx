import React, { useEffect, useState } from 'react';
import { CalendarPlus, FileText, Search } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type {
  Appointment,
  AuthUser,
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
  const [submitting, setSubmitting] = useState(false);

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
    if (!bookModalOpen) return;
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

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId || !selectedSlot) {
      onNotify('Please select a physician and an available time slot.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: user.role === 'patient' ? undefined : Number(selectedPatientId),
          doctor_id: Number(selectedDoctorId),
          department_id: selectedDeptId ? Number(selectedDeptId) : undefined,
          appointment_date: appointmentDate,
          time_slot: selectedSlot,
          reason,
          deposit_amount: Number(depositAmount) || 0,
          payment_method: paymentMethod,
        }),
      });
      const depositNum = Number(depositAmount) || 0;
      onNotify(
        depositNum > 0
          ? `Appointment scheduled with ${sym}${depositNum} advance deposit.`
          : 'Appointment scheduled successfully.'
      );
      setReason('');
      onCloseBookModal();
      fetchAppointments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to book appointment.', 'error');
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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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

        <div className="flex items-center gap-3">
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap shrink-0"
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
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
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
      )}

      {/* Book Appointment Modal */}
      <Modal
        open={bookModalOpen}
        onClose={onCloseBookModal}
        title="Schedule Appointment"
        subtitle="Real-time doctor slot validation prevents duplicate bookings."
      >
        <form onSubmit={handleBookSubmit} className="space-y-4">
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
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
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
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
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
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-800">
                  Advance Consultation Deposit
                </span>
                <p className="text-[11px] text-slate-500">
                  Pay ₹100 or custom partial deposit upfront; balance due at clinic.
                </p>
              </div>
              {selectedDoctorObj && (
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">Doctor Fee</div>
                  <div className="text-xs font-bold text-slate-700">{sym}{selectedDoctorObj.consultation_fee}</div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Deposit Amount ({sym})
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">{sym}</span>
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
                <div className="flex items-center gap-1.5 mt-1.5">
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
                      {sym}{selectedDoctorObj.consultation_fee} (Full)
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
                  <option value="Card">Debit / Credit Card</option>
                  <option value="Net Banking">Net Banking</option>
                  <option value="Cash">Cash at Counter</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {Number(depositAmount) > 0 ? (
                    selectedDoctorObj && Number(depositAmount) < selectedDoctorObj.consultation_fee ? (
                      <span className="text-amber-700 font-medium">
                        Partial advance: {sym}{depositAmount}. Remaining due: {sym}{Math.max(0, selectedDoctorObj.consultation_fee - Number(depositAmount))}
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-medium">Advance deposit of {sym}{depositAmount} recorded.</span>
                    )
                  ) : (
                    <span>No upfront deposit — settle bill at clinic.</span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseBookModal}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedSlot}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
            >
              {submitting ? 'Scheduling...' : 'Confirm Appointment'}
            </button>
          </div>
        </form>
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

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveAppt(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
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
