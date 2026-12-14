import React, { useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { AuthUser, HospitalSettings, Patient } from '../../types/medicare';
import { PrivacyPolicyModal } from '../common/PrivacyPolicyModal';

interface ProfileSettingsViewProps {
  user: AuthUser;
  patientProfile: Patient | null;
  hospitalSettings: HospitalSettings;
  onRefreshSession: () => void;
  onAccountDeleted: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ProfileSettingsView({
  user,
  patientProfile,
  hospitalSettings,
  onRefreshSession,
  onAccountDeleted,
  onNotify,
}: ProfileSettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Patient demographics
  const [dob, setDob] = useState(patientProfile?.date_of_birth || '');
  const [gender, setGender] = useState(patientProfile?.gender || 'Prefer not to say');
  const [bloodGroup, setBloodGroup] = useState(patientProfile?.blood_group || '');
  const [address, setAddress] = useState(patientProfile?.address || '');
  const [emergencyName, setEmergencyName] = useState(
    patientProfile?.emergency_contact_name || ''
  );
  const [emergencyPhone, setEmergencyPhone] = useState(
    patientProfile?.emergency_contact_phone || ''
  );
  const [allergies, setAllergies] = useState(patientProfile?.allergies || '');

  // Admin hospital settings
  const [settings, setSettings] = useState<HospitalSettings>(hospitalSettings);
  const [samplePassword, setSamplePassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Privacy Policy & Account Deletion
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          phone,
          currentPassword: newPassword ? currentPassword : undefined,
          newPassword: newPassword || undefined,
          patientDetails:
            user.role === 'patient'
              ? {
                  date_of_birth: dob,
                  gender,
                  blood_group: bloodGroup,
                  address,
                  emergency_contact_name: emergencyName,
                  emergency_contact_phone: emergencyPhone,
                  allergies,
                }
              : undefined,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onRefreshSession();
      onNotify('Your profile has been updated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      onRefreshSession();
      onNotify('Hospital settings saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleLoadSampleData = async (e: React.FormEvent) => {
    e.preventDefault();
    setSeeding(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/settings/seed-sample', {
        method: 'POST',
        body: JSON.stringify({ staffPassword: samplePassword }),
      });
      setSamplePassword('');
      onRefreshSession();
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmDelete) {
      onNotify('Please confirm permanent account deletion before continuing.', 'error');
      return;
    }
    setDeletingAccount(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      setDeletePassword('');
      setConfirmDelete(false);
      onNotify(res.message || 'Your account has been permanently deleted.');
      onAccountDeleted();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete account.', 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 max-w-3xl">
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Personal Profile & Security</h2>
          <p className="text-xs text-slate-500 break-all">
            Signed in as <span className="font-mono">{user.email}</span> ({user.role})
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {user.role === 'patient' && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Patient Medical Demographics
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                  <option>Prefer not to say</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Blood Group
                </label>
                <input
                  type="text"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Emergency Contact
                </label>
                <input
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Emergency Phone
                </label>
                <input
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Allergies</label>
                <input
                  type="text"
                  value={allergies}
                  onChange={(e) => setAllergies(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Current Password (only to change password)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Password (8+ characters)
            </label>
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {user.role === 'admin' && (
        <>
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Hospital Configuration</h2>
              <p className="text-xs text-slate-500">
                Branding, tax rate, and contact details reflected on invoices and dashboards.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Hospital Name
                </label>
                <input
                  type="text"
                  required
                  value={settings.hospital_name}
                  onChange={(e) => setSettings({ ...settings, hospital_name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={settings.hospital_phone}
                  onChange={(e) => setSettings({ ...settings, hospital_phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={settings.hospital_address}
                  onChange={(e) =>
                    setSettings({ ...settings, hospital_address: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Tax Rate (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.1"
                  value={settings.default_tax_rate}
                  onChange={(e) =>
                    setSettings({ ...settings, default_tax_rate: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Currency
                </label>
                <select
                  value={settings.currency_symbol || '₹'}
                  onChange={(e) => setSettings({ ...settings, currency_symbol: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="₹">₹ — Indian Rupee (INR)</option>
                  <option value="$">$ — US Dollar (USD)</option>
                  <option value="€">€ — Euro (EUR)</option>
                  <option value="£">£ — British Pound (GBP)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Official Hospital Email
                </label>
                <input
                  type="email"
                  value={settings.hospital_email}
                  onChange={(e) => setSettings({ ...settings, hospital_email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Dashboard Announcement Banner
              </label>
              <input
                type="text"
                value={settings.announcement_banner}
                onChange={(e) =>
                  setSettings({ ...settings, announcement_banner: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
              >
                {savingSettings ? 'Saving...' : 'Save Hospital Settings'}
              </button>
            </div>
          </form>

          <form
            onSubmit={handleLoadSampleData}
            className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 space-y-3"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Sample Clinical Data Loader
              </h2>
              <p className="text-xs text-slate-500">
                If your hospital database has no departments yet, populate 5 departments, 4
                physicians, 1 receptionist, 3 patients, appointments, invoices, and bank accounts.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="password"
                required
                minLength={8}
                value={samplePassword}
                onChange={(e) => setSamplePassword(e.target.value)}
                placeholder="Choose password (8+ chars) for sample staff & patients"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={seeding}
                className="px-4 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                {seeding ? 'Populating...' : 'Populate Sample Data'}
              </button>
            </div>
          </form>
        </>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-600" />
            <h2 className="text-sm font-semibold text-slate-900">Privacy Policy &amp; Data Protection</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Review how {hospitalSettings.hospital_name || 'Siva Hospital'} handles patient records,
            HTTPS encryption, and UPI payment references.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPrivacyOpen(true)}
          className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap"
        >
          View Privacy Policy
        </button>
      </div>

      <form
        onSubmit={handleDeleteAccount}
        className="bg-white border border-rose-200 rounded-lg p-4 sm:p-6 space-y-4"
      >
        <div>
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-600" />
            <h2 className="text-sm font-semibold text-rose-900">Delete Account</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Permanently delete your login credentials, personal profile details, and associated
            records from {hospitalSettings.hospital_name || 'Siva Hospital'}. This action cannot be
            undone.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Confirm Current Password
            </label>
            <input
              type="password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter your current password to confirm"
              className="w-full sm:max-w-sm px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span className="text-xs text-slate-600">
              I understand that deleting my account permanently removes my profile, appointments,
              invoices, and notifications.
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={deletingAccount || !deletePassword || !confirmDelete}
            className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
          >
            {deletingAccount ? 'Deleting Account...' : 'Delete My Account'}
          </button>
        </div>
      </form>

      <PrivacyPolicyModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        hospitalName={hospitalSettings.hospital_name}
        contactEmail={hospitalSettings.hospital_email}
      />
    </div>
  );
}
