import React, { useEffect, useState } from 'react';
import { KeyRound, UserPlus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { ReceptionistUser } from '../../types/medicare';
import { EmptyState, Modal, StatusIndicator, TableSkeleton } from '../ui/Primitives';

interface StaffManagementViewProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function StaffManagementView({ onNotify }: StaffManagementViewProps) {
  const [loading, setLoading] = useState(true);
  const [receptionists, setReceptionists] = useState<ReceptionistUser[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<ReceptionistUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
  });

  const loadReceptionists = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ receptionists: ReceptionistUser[] }>(
        '/api/users/receptionists'
      );
      setReceptionists(res.receptionists);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load receptionists.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReceptionists();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/users/receptionists', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onNotify('Receptionist account created.');
      setModalOpen(false);
      setForm({ name: '', email: '', password: '', phone: '' });
      loadReceptionists();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create receptionist.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (rec: ReceptionistUser) => {
    try {
      await apiRequest(`/api/users/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !rec.is_active }),
      });
      onNotify(`${rec.name} ${rec.is_active ? 'deactivated' : 'activated'}.`);
      loadReceptionists();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/users/${resetTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ newPassword }),
      });
      onNotify(`Password updated for ${resetTarget.name}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Password update failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Front-Desk Receptionists</h2>
          <p className="text-xs text-slate-500">
            Manage receptionist access for patient intake, scheduling, and billing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add Receptionist</span>
        </button>
      </div>

      {loading ? (
        <TableSkeleton rows={4} cols={5} />
      ) : receptionists.length === 0 ? (
        <EmptyState
          title="No receptionists registered"
          description="Add front-desk staff accounts to handle patient check-ins, appointments, and billing."
          actionLabel="Add Receptionist"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {receptionists.map((rec) => (
              <div
                key={rec.id}
                className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-slate-500">{rec.user_code}</div>
                    <div className="font-semibold text-sm text-slate-900 mt-0.5 truncate">
                      {rec.name}
                    </div>
                    <div className="text-xs text-slate-500 break-all">{rec.email}</div>
                    {rec.phone && <div className="text-xs text-slate-500 mt-0.5">{rec.phone}</div>}
                  </div>
                  <div className="shrink-0">
                    <StatusIndicator status={rec.is_active ? 'Active' : 'Inactive'} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(rec);
                      setNewPassword('');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Reset Password</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(rec)}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap ${
                      rec.is_active
                        ? 'text-rose-700 border-rose-200 hover:bg-rose-50'
                        : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                    }`}
                  >
                    {rec.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Staff ID</th>
                  <th className="py-3 px-4">Name & Email</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {receptionists.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{rec.user_code}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{rec.name}</div>
                      <div className="text-xs text-slate-500">{rec.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{rec.phone || '—'}</td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={rec.is_active ? 'Active' : 'Inactive'} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(rec);
                            setNewPassword('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Reset Password</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(rec)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                            rec.is_active
                              ? 'text-rose-700 border-rose-200 hover:bg-rose-50'
                              : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                          }`}
                        >
                          {rec.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register Receptionist Account"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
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
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
            >
              {submitting ? 'Creating...' : 'Create Receptionist'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password — ${resetTarget?.name}`}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Password (8+ characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
