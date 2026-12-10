import React, { useState } from 'react';
import { apiRequest } from '../../lib/api';
import type { AuthUser, HospitalSettings, Patient } from '../../types/medicare';

interface ProfileSettingsViewProps {
  user: AuthUser;
  patientProfile: Patient | null;
  hospitalSettings: HospitalSettings;
  onRefreshSession: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ProfileSettingsView({
  user,
  patientProfile,
  hospitalSettings,
  onRefreshSession,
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

  return (
    <div className="space-y-8 max-w-3xl">
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Personal Profile & Security</h2>
          <p className="text-xs text-slate-500">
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
            className="px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {user.role === 'admin' && (
        <>
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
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
                className="px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
              >
                {savingSettings ? 'Saving...' : 'Save Hospital Settings'}
              </button>
            </div>
          </form>

          <form
            onSubmit={handleLoadSampleData}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-3"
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
    </div>
  );
}
