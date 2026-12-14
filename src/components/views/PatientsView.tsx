import React, { useEffect, useState } from 'react';
import { Eye, Search, UserPlus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { Appointment, AuthUser, Patient } from '../../types/medicare';
import { EmptyState, Modal, StatusIndicator, TableSkeleton } from '../ui/Primitives';

interface PatientsViewProps {
  user: AuthUser;
  registerModalOpen: boolean;
  onOpenRegisterModal: () => void;
  onCloseRegisterModal: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function PatientsView({
  user,
  registerModalOpen,
  onOpenRegisterModal,
  onCloseRegisterModal,
  onNotify,
}: PatientsViewProps) {
  const [loading, setLoading] = useState(true);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Selected dossier
  const [dossier, setDossier] = useState<{
    patient: Patient;
    appointments: Appointment[];
  } | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editAllergies, setEditAllergies] = useState('');

  // Register/Edit patient form
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    date_of_birth: '',
    gender: 'Prefer not to say',
    blood_group: '',
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    allergies: '',
    medical_notes: '',
  });

  const loadPatients = async () => {
    setLoading(true);
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiRequest<{ patients: Patient[] }>(`/api/patients${q}`);
      setPatients(res.patients);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load patients.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPatients();
  }, []);

  const openDossier = async (patientId: number) => {
    try {
      const res = await apiRequest<{ patient: Patient; appointments: Appointment[] }>(
        `/api/patients/${patientId}`
      );
      setDossier(res);
      setEditNotes(res.patient.medical_notes || '');
      setEditAllergies(res.patient.allergies || '');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to open patient record.', 'error');
    }
  };

  const handleSaveClinicalInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/patients/${dossier.patient.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          allergies: editAllergies,
          medical_notes: editNotes,
        }),
      });
      onNotify('Patient medical notes updated.');
      openDossier(dossier.patient.id);
      loadPatients();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update clinical notes.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingPatient) {
        await apiRequest(`/api/patients/${editingPatient.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            phone: form.phone,
            date_of_birth: form.date_of_birth,
            gender: form.gender,
            blood_group: form.blood_group,
            address: form.address,
            emergency_contact_name: form.emergency_contact_name,
            emergency_contact_phone: form.emergency_contact_phone,
            allergies: form.allergies,
            medical_notes: form.medical_notes,
          }),
        });
        onNotify('Patient record updated.');
        setEditingPatient(null);
      } else {
        await apiRequest('/api/patients', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        onNotify('New patient registered.');
        onCloseRegisterModal();
      }
      setForm({
        name: '',
        email: '',
        password: '',
        phone: '',
        date_of_birth: '',
        gender: 'Prefer not to say',
        blood_group: '',
        address: '',
        emergency_contact_name: '',
        emergency_contact_phone: '',
        allergies: '',
        medical_notes: '',
      });
      loadPatients();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save patient.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (p: Patient) => {
    setEditingPatient(p);
    setForm({
      name: p.name,
      email: p.email,
      password: '',
      phone: p.phone || '',
      date_of_birth: p.date_of_birth || '',
      gender: p.gender || 'Prefer not to say',
      blood_group: p.blood_group || '',
      address: p.address || '',
      emergency_contact_name: p.emergency_contact_name || '',
      emergency_contact_phone: p.emergency_contact_phone || '',
      allergies: p.allergies || '',
      medical_notes: p.medical_notes || '',
    });
  };

  const canManage = user.role === 'admin' || user.role === 'receptionist';
  const filtered = patients.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.patient_code.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      (p.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="relative flex-1 max-w-full sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by patient ID, name, email, or phone..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
          />
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditingPatient(null);
              onOpenRegisterModal();
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register Patient</span>
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No patient records found"
          description={
            user.role === 'doctor'
              ? 'Patients assigned to your consultations will appear here.'
              : 'Register a new patient to start managing medical records and appointments.'
          }
          actionLabel={canManage ? 'Register Patient' : undefined}
          onAction={canManage ? onOpenRegisterModal : undefined}
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((p) => (
              <div
                key={p.id}
                className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-medium text-slate-500">
                      {p.patient_code}
                    </div>
                    <div className="font-semibold text-sm text-slate-900 mt-0.5 truncate">
                      {p.name}
                    </div>
                    <div className="text-xs text-slate-500 break-all">
                      {p.email}
                      {p.phone ? ` · ${p.phone}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <StatusIndicator status={p.is_active ? 'Active' : 'Inactive'} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                  <span>
                    {p.gender || '—'}
                    {p.blood_group ? ` · ${p.blood_group}` : ''}
                    {p.date_of_birth ? ` · DOB ${p.date_of_birth}` : ''}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    Reg {p.registration_date}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openDossier(p.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Details</span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="flex-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      Edit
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
                  <th className="py-3 px-4">Patient ID</th>
                  <th className="py-3 px-4">Full Name & Contact</th>
                  <th className="py-3 px-4">Demographics</th>
                  <th className="py-3 px-4">Registered</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700">
                      {p.patient_code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        {p.email} {p.phone ? `· ${p.phone}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {p.gender || '—'} {p.blood_group ? `· ${p.blood_group}` : ''}{' '}
                      {p.date_of_birth ? `· DOB ${p.date_of_birth}` : ''}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      {p.registration_date}
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={p.is_active ? 'Active' : 'Inactive'} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDossier(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                          >
                            Edit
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

      {/* Register / Edit Modal */}
      <Modal
        open={registerModalOpen || Boolean(editingPatient)}
        onClose={() => {
          onCloseRegisterModal();
          setEditingPatient(null);
        }}
        title={editingPatient ? `Edit Patient — ${editingPatient.patient_code}` : 'Register New Patient'}
      >
        <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {!editingPatient && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Portal Password (8+ chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">DOB</label>
              <input
                type="date"
                value={form.date_of_birth}
                onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
                <option>Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Blood Group</label>
              <input
                type="text"
                value={form.blood_group}
                onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                placeholder="O+"
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Emergency Contact Name
              </label>
              <input
                type="text"
                value={form.emergency_contact_name}
                onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Emergency Contact Phone
              </label>
              <input
                type="tel"
                value={form.emergency_contact_phone}
                onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Allergies</label>
            <input
              type="text"
              value={form.allergies}
              onChange={(e) => setForm({ ...form, allergies: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                onCloseRegisterModal();
                setEditingPatient(null);
              }}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingPatient ? 'Save Changes' : 'Register Patient'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Patient Clinical Dossier Modal */}
      <Modal
        open={Boolean(dossier)}
        onClose={() => setDossier(null)}
        title={dossier ? `${dossier.patient.name} (${dossier.patient.patient_code})` : ''}
        subtitle="Protected patient profile and clinical history"
        maxWidth="max-w-2xl"
      >
        {dossier && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs">
              <div>
                <div className="text-slate-500">Email</div>
                <div className="font-medium text-slate-900 mt-0.5 break-all">
                  {dossier.patient.email}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Phone</div>
                <div className="font-medium text-slate-900 mt-0.5">{dossier.patient.phone || '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">Blood Group · Gender</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {dossier.patient.blood_group || '—'} · {dossier.patient.gender}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Date of Birth</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {dossier.patient.date_of_birth || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Emergency Contact</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {dossier.patient.emergency_contact_name || '—'}{' '}
                  {dossier.patient.emergency_contact_phone}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Address</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {dossier.patient.address || '—'}
                </div>
              </div>
            </div>

            {user.role === 'doctor' || user.role === 'admin' ? (
              <form onSubmit={handleSaveClinicalInfo} className="space-y-3 pt-4 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allergies</label>
                  <input
                    type="text"
                    value={editAllergies}
                    onChange={(e) => setEditAllergies(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Clinical Summary & Medical Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
                  >
                    {submitting ? 'Updating...' : 'Update Medical Notes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="pt-4 border-t border-slate-200 text-xs space-y-2">
                <div>
                  <span className="font-medium text-slate-600">Allergies:</span>{' '}
                  <span className="text-slate-900">{dossier.patient.allergies || 'None recorded'}</span>
                </div>
                <div>
                  <span className="font-medium text-slate-600">Clinical Notes:</span>{' '}
                  <span className="text-slate-900">
                    {dossier.patient.medical_notes || 'No notes on file'}
                  </span>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Appointment History</h3>
              {dossier.appointments.length === 0 ? (
                <p className="text-xs text-slate-500">No visits recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {dossier.appointments.map((apt) => (
                    <div
                      key={apt.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4"
                    >
                      <div>
                        <div className="font-medium text-slate-900">
                          {apt.doctor_name} · {apt.department_name}
                        </div>
                        <div className="text-slate-500">{apt.reason}</div>
                      </div>
                      <div className="sm:text-right flex sm:block items-center justify-between gap-2">
                        <div className="font-mono text-slate-600">
                          {apt.appointment_date} {apt.time_slot}
                        </div>
                        <StatusIndicator status={apt.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
