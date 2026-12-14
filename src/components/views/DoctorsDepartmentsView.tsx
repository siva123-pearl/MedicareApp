import React, { useEffect, useState } from 'react';
import { Building2, Plus, Search, Stethoscope } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { AuthUser, Department, Doctor, HospitalSettings } from '../../types/medicare';
import { EmptyState, Modal, StatusIndicator, TableSkeleton } from '../ui/Primitives';

interface DoctorsDepartmentsViewProps {
  user: AuthUser;
  hospitalSettings: HospitalSettings;
  onBookWithDoctor: (doctorId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function DoctorsDepartmentsView({
  user,
  hospitalSettings,
  onBookWithDoctor,
  onNotify,
}: DoctorsDepartmentsViewProps) {
  const sym = hospitalSettings.currency_symbol || '₹';
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<'doctors' | 'departments'>('doctors');
  const [loading, setLoading] = useState(true);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [filterDept, setFilterDept] = useState<string>('');
  const [search, setSearch] = useState('');

  // Doctor modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<Doctor | null>(null);
  const [docForm, setDocForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    department_id: '',
    specialization: '',
    qualification: '',
    experience_years: '5',
    consultation_fee: '150',
    availability_status: 'Available' as Doctor['availability_status'],
    available_days: 'Mon, Tue, Wed, Thu, Fri',
  });

  // Department modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptForm, setDeptForm] = useState({
    name: '',
    description: '',
    head_doctor_name: '',
    floor_wing: '',
  });

  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [docRes, deptRes] = await Promise.all([
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
        apiRequest<{ departments: Department[] }>('/api/departments'),
      ]);
      setDoctors(docRes.doctors);
      setDepartments(deptRes.departments);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load clinical directory.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openNewDoctor = () => {
    setEditingDoc(null);
    setDocForm({
      name: '',
      email: '',
      password: '',
      phone: '',
      department_id: departments[0] ? String(departments[0].id) : '',
      specialization: '',
      qualification: '',
      experience_years: '5',
      consultation_fee: '150',
      availability_status: 'Available',
      available_days: 'Mon, Tue, Wed, Thu, Fri',
    });
    setDocModalOpen(true);
  };

  const openEditDoctor = (d: Doctor) => {
    setEditingDoc(d);
    setDocForm({
      name: d.name,
      email: d.email,
      password: '',
      phone: d.phone || '',
      department_id: String(d.department_id),
      specialization: d.specialization,
      qualification: d.qualification,
      experience_years: String(d.experience_years),
      consultation_fee: String(d.consultation_fee),
      availability_status: d.availability_status,
      available_days: d.available_days,
    });
    setDocModalOpen(true);
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingDoc) {
        await apiRequest(`/api/doctors/${editingDoc.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: docForm.name,
            phone: docForm.phone,
            department_id: Number(docForm.department_id),
            specialization: docForm.specialization,
            qualification: docForm.qualification,
            experience_years: Number(docForm.experience_years),
            consultation_fee: Number(docForm.consultation_fee),
            availability_status: docForm.availability_status,
            available_days: docForm.available_days,
          }),
        });
        onNotify('Doctor profile updated.');
      } else {
        await apiRequest('/api/doctors', {
          method: 'POST',
          body: JSON.stringify({
            ...docForm,
            department_id: Number(docForm.department_id),
            experience_years: Number(docForm.experience_years),
            consultation_fee: Number(docForm.consultation_fee),
          }),
        });
        onNotify('New physician registered.');
      }
      setDocModalOpen(false);
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save physician.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDoctorActive = async (d: Doctor) => {
    try {
      await apiRequest(`/api/doctors/${d.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !d.is_active }),
      });
      onNotify(`${d.name} ${d.is_active ? 'deactivated' : 'activated'}.`);
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingDept) {
        await apiRequest(`/api/departments/${editingDept.id}`, {
          method: 'PATCH',
          body: JSON.stringify(deptForm),
        });
        onNotify('Department updated.');
      } else {
        await apiRequest('/api/departments', {
          method: 'POST',
          body: JSON.stringify(deptForm),
        });
        onNotify('Department created.');
      }
      setDeptModalOpen(false);
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save department.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDepartmentActive = async (dep: Department) => {
    try {
      await apiRequest(`/api/departments/${dep.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !dep.is_active }),
      });
      onNotify(`${dep.name} ${dep.is_active ? 'deactivated' : 'activated'}.`);
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update department.', 'error');
    }
  };

  const filteredDoctors = doctors.filter((d) => {
    if (filterDept && String(d.department_id) !== filterDept) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      d.name.toLowerCase().includes(q) ||
      d.specialization.toLowerCase().includes(q) ||
      d.department_name.toLowerCase().includes(q) ||
      d.doctor_code.toLowerCase().includes(q)
    );
  });

  const canBook = user.role === 'patient' || user.role === 'receptionist' || user.role === 'admin';

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
        <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setTab('doctors')}
            className={`px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'doctors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Physicians ({doctors.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('departments')}
            className={`px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'departments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Departments ({departments.length})
          </button>
        </div>

        {tab === 'doctors' ? (
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
            <select
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">All Departments</option>
              {departments.map((dep) => (
                <option key={dep.id} value={dep.id}>
                  {dep.name}
                </option>
              ))}
            </select>
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search physician or specialty..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={openNewDoctor}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Doctor</span>
              </button>
            )}
          </div>
        ) : (
          isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingDept(null);
                setDeptForm({ name: '', description: '', head_doctor_name: '', floor_wing: '' });
                setDeptModalOpen(true);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Department</span>
            </button>
          )
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : tab === 'doctors' ? (
        filteredDoctors.length === 0 ? (
          <EmptyState
            title="No physicians found"
            description="Adjust your department filter or add physicians from the Admin console."
            actionLabel={isAdmin ? 'Add Doctor' : undefined}
            onAction={isAdmin ? openNewDoctor : undefined}
          />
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
                      <div className="text-slate-500">Experience</div>
                      <div className="font-mono text-slate-900 tabular-nums mt-0.5">
                        {doc.experience_years} yrs
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Schedule</div>
                      <div className="text-slate-700 mt-0.5">{doc.available_days}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Availability</div>
                      <div className="mt-0.5">
                        <StatusIndicator
                          status={doc.is_active ? doc.availability_status : 'Inactive'}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  {canBook && doc.is_active === 1 && (
                    <button
                      type="button"
                      onClick={() => onBookWithDoctor(doc.id)}
                      className="flex-1 min-w-[140px] px-3 py-1.5 text-xs font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700 whitespace-nowrap"
                    >
                      Book Consultation
                    </button>
                  )}
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditDoctor(doc)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleDoctorActive(doc)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                          doc.is_active
                            ? 'text-rose-700 border-rose-200 hover:bg-rose-50'
                            : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                        }`}
                      >
                        {doc.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : departments.length === 0 ? (
        <EmptyState
          title="No departments configured"
          description="Create clinical departments to organize physicians and appointment schedules."
          actionLabel={isAdmin ? 'Add Department' : undefined}
          onAction={isAdmin ? () => setDeptModalOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {departments.map((dep) => (
            <div
              key={dep.id}
              className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {dep.code} · {dep.floor_wing || 'Main Building'}
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-slate-900">{dep.name}</h3>
                  </div>
                  <Building2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                </div>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  {dep.description || 'Clinical specialty department.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 text-xs">
                <div className="text-slate-600">
                  Head: <span className="font-medium text-slate-900">{dep.head_doctor_name || 'TBA'}</span>{' '}
                  · <span className="font-mono tabular-nums">{dep.doctor_count ?? 0}</span> active doctors
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDept(dep);
                        setDeptForm({
                          name: dep.name,
                          description: dep.description || '',
                          head_doctor_name: dep.head_doctor_name || '',
                          floor_wing: dep.floor_wing || '',
                        });
                        setDeptModalOpen(true);
                      }}
                      className="px-2.5 py-1 font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleDepartmentActive(dep)}
                      className="px-2.5 py-1 font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      {dep.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Doctor Form Modal */}
      <Modal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title={editingDoc ? `Edit Physician — ${editingDoc.doctor_code}` : 'Register New Physician'}
      >
        <form onSubmit={handleSaveDoctor} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={docForm.name}
                onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
                placeholder="Dr. Julian Reid"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="tel"
                value={docForm.phone}
                onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {!editingDoc && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
                <input
                  type="email"
                  required
                  value={docForm.email}
                  onChange={(e) => setDocForm({ ...docForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (8+ chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={docForm.password}
                  onChange={(e) => setDocForm({ ...docForm, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                required
                value={docForm.department_id}
                onChange={(e) => setDocForm({ ...docForm, department_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select department...</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Specialization
              </label>
              <input
                type="text"
                required
                value={docForm.specialization}
                onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })}
                placeholder="Interventional Cardiology"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qualification
              </label>
              <input
                type="text"
                required
                value={docForm.qualification}
                onChange={(e) => setDocForm({ ...docForm, qualification: e.target.value })}
                placeholder="MD, FACC"
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Experience (yrs)
              </label>
              <input
                type="number"
                min={0}
                value={docForm.experience_years}
                onChange={(e) => setDocForm({ ...docForm, experience_years: e.target.value })}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fee ({sym})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={docForm.consultation_fee}
                onChange={(e) => setDocForm({ ...docForm, consultation_fee: e.target.value })}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Availability Status
              </label>
              <select
                value={docForm.availability_status}
                onChange={(e) =>
                  setDocForm({
                    ...docForm,
                    availability_status: e.target.value as Doctor['availability_status'],
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Available">Available</option>
                <option value="In Consultation">In Consultation</option>
                <option value="On Leave">On Leave</option>
                <option value="Unavailable">Unavailable</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Available Days
              </label>
              <input
                type="text"
                value={docForm.available_days}
                onChange={(e) => setDocForm({ ...docForm, available_days: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDocModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
            >
              {submitting ? 'Saving...' : editingDoc ? 'Save Physician' : 'Add Physician'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Department Modal */}
      <Modal
        open={deptModalOpen}
        onClose={() => setDeptModalOpen(false)}
        title={editingDept ? `Edit Department — ${editingDept.code}` : 'Create Hospital Department'}
      >
        <form onSubmit={handleSaveDepartment} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department Name
            </label>
            <input
              type="text"
              required
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              placeholder="Cardiology"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Head Physician
              </label>
              <input
                type="text"
                value={deptForm.head_doctor_name}
                onChange={(e) => setDeptForm({ ...deptForm, head_doctor_name: e.target.value })}
                placeholder="Dr. Elena Rostova"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Floor / Wing
              </label>
              <input
                type="text"
                value={deptForm.floor_wing}
                onChange={(e) => setDeptForm({ ...deptForm, floor_wing: e.target.value })}
                placeholder="East Wing · Floor 3"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={deptForm.description}
              onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDeptModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
            >
              {submitting ? 'Saving...' : editingDept ? 'Update Department' : 'Create Department'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
