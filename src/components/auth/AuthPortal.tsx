import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest, setAuthToken } from '../../lib/api';
import type { AuthUser, HospitalSettings } from '../../types/medicare';
import { PrivacyPolicyModal } from '../common/PrivacyPolicyModal';
import { MediCareLogo } from '../ui/Primitives';

interface AuthPortalProps {
  needsAdminSetup: boolean;
  passcodeConfigured: boolean;
  hospitalName: string;
  initialMode?: AuthMode;
  onBackToHome?: () => void;
  onAuthenticated: (
    payload: {
      user: AuthUser;
      doctorProfile: any;
      patientProfile: any;
      hospitalSettings: HospitalSettings;
    },
    isNewPatientRegistration?: boolean
  ) => void;
}

type AuthMode = 'setup-admin' | 'login' | 'register' | 'forgot' | 'reset';

export function AuthPortal({
  needsAdminSetup,
  passcodeConfigured,
  hospitalName,
  initialMode,
  onBackToHome,
  onAuthenticated,
}: AuthPortalProps) {
  const [mode, setMode] = useState<AuthMode>(
    initialMode || (needsAdminSetup ? 'setup-admin' : 'login')
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login / Reset state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [resetCode, setResetCode] = useState('');

  // Setup Admin / Patient Registration state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('Prefer not to say');
  const [bloodGroup, setBloodGroup] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [allergies, setAllergies] = useState('');
  const [loadSampleData, setLoadSampleData] = useState(true);
  const [sampleStaffPassword, setSampleStaffPassword] = useState('');

  const [imgError, setImgError] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        doctorProfile: any;
        patientProfile: any;
        hospitalSettings: HospitalSettings;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        doctorProfile: any;
        patientProfile: any;
        hospitalSettings: HospitalSettings;
      }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          password,
          phone,
          adminPasscode: passcodeConfigured ? adminPasscode : undefined,
          loadSampleData,
          sampleStaffPassword: loadSampleData ? sampleStaffPassword : undefined,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize administrator.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        doctorProfile: any;
        patientProfile: any;
        hospitalSettings: HospitalSettings;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          password,
          phone,
          date_of_birth: dob,
          gender,
          blood_group: bloodGroup,
          address,
          emergency_contact_name: emergencyName,
          emergency_contact_phone: emergencyPhone,
          allergies,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; smtpConfigured: boolean }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
        }
      );
      setInfo(res.message);
      if (res.smtpConfigured) {
        setMode('reset');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code: resetCode, newPassword: password }),
      });
      setInfo(res.message);
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-white lg:bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch overflow-x-hidden">
      {/* Left Architectural Clinical Showcase */}
      <div className="hidden lg:flex lg:col-span-6 min-w-0 relative overflow-hidden bg-slate-900">
        {!imgError ? (
          <img
            src="/src/assets/images/medicare_hospital_lobby_1796875007401.jpg"
            alt="MediCare hospital atrium and patient reception"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-sky-900 via-slate-900 to-teal-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-900/20" />
        <div className="relative z-10 mt-auto p-12 text-white max-w-xl">
          <p className="text-xs font-medium tracking-wide text-emerald-300">
            Unified Clinical Operations
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance">
            {hospitalName}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-200">
            Role-based workspaces for Administrators, Physicians, Front-Desk Receptionists, and
            Patients—connecting scheduling, medical records, itemized billing, and PDF invoicing.
          </p>
          <div className="mt-6 grid grid-cols-3 gap-6 pt-6 border-t border-white/15 text-xs">
            <div>
              <div className="font-semibold text-white">Appointments</div>
              <div className="mt-1 text-slate-300">Slot conflict protection</div>
            </div>
            <div>
              <div className="font-semibold text-white">Billing & PDF</div>
              <div className="mt-1 text-slate-300">Itemized invoice downloads</div>
            </div>
            <div>
              <div className="font-semibold text-white">Access Control</div>
              <div className="mt-1 text-slate-300">Role-scoped patient records</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Interactive Auth Panel */}
      <div className="min-w-0 lg:col-span-6 flex flex-col justify-start lg:justify-center px-4 pt-5 pb-8 pb-safe sm:px-10 sm:py-10 lg:px-16 bg-white">
        <div className="w-full min-w-0 max-w-md mx-auto flex flex-col flex-1 lg:flex-initial">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <MediCareLogo />
              {onBackToHome && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="sm:hidden min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
                >
                  Back to Home
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 min-w-0">
              {onBackToHome && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="hidden sm:inline-flex px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
                >
                  Back to Home
                </button>
              )}
              {!needsAdminSetup && (
                <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`min-h-[40px] sm:min-h-0 px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                      mode === 'login' || mode === 'forgot' || mode === 'reset'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className={`min-h-[40px] sm:min-h-0 px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Patient Sign Up
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Hospital Context Banner */}
          <div className="lg:hidden mt-4 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {hospitalName || 'Siva Hospital'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Appointments · Clinical Records · Billing
              </div>
            </div>
            <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              {error}
            </div>
          )}
          {info && (
            <div
              role="status"
              className="mt-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
            >
              {info}
            </div>
          )}

          {mode === 'setup-admin' && (
            <form onSubmit={handleSetupAdmin} className="mt-6 sm:mt-8 space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
                  <ShieldCheck className="w-4 h-4" />
                  <span>First-Run Workspace Initialization</span>
                </div>
                <h2 className="mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Claim Hospital Administrator
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Create the primary administrator account to unlock MediCare dashboards.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Administrator Full Name
                </label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dr. Sarah Jenkins"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Work Email
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@medicare.local"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (415) 555-0100"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Administrator Password (8+ characters)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full px-3.5 py-2.5 pr-12 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                    className="absolute inset-y-0 right-0 px-3 flex items-center justify-center min-w-[44px] text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {passcodeConfigured && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Server Admin Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="Enter configured ADMIN_PASSCODE"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={loadSampleData}
                    onChange={(e) => setLoadSampleData(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 shrink-0"
                  />
                  <span className="text-xs text-slate-600 leading-relaxed">
                    Populate initial hospital departments, physicians, receptionist, patients,
                    appointments, invoices, and bank accounts for immediate evaluation.
                  </span>
                </label>

                {loadSampleData && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Initial Password for Sample Staff & Patient Accounts
                    </label>
                    <input
                      type="password"
                      required={loadSampleData}
                      minLength={8}
                      value={sampleStaffPassword}
                      onChange={(e) => setSampleStaffPassword(e.target.value)}
                      placeholder="Choose password (8+ chars) for sample accounts"
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                <span>{loading ? 'Initializing...' : 'Initialize MediCare Admin'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-6 sm:mt-8 space-y-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Sign in to MediCare
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Access your Administrator, Doctor, Receptionist, or Patient portal.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.org"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                    }}
                    className="py-1 px-1 -mr-1 text-xs font-medium text-sky-700 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-12 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                    className="absolute inset-y-0 right-0 px-3 flex items-center justify-center min-w-[44px] text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegisterPatient} className="mt-6 sm:mt-8 space-y-3.5">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <UserPlus className="w-4 h-4" />
                  <span>Patient Portal Enrollment</span>
                </div>
                <h2 className="mt-1 text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Create Patient Account
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (415) 555-0199"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password (8+ chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full px-3 sm:px-2.5 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600 bg-white"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 sm:px-2.5 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600 bg-white"
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                    <option>Prefer not to say</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Blood Group</label>
                  <input
                    type="text"
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    placeholder="O+"
                    className="w-full px-3 sm:px-2.5 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  autoComplete="street-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, City, State"
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Emergency Contact
                  </label>
                  <input
                    type="text"
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    placeholder="Contact name"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Emergency Phone
                  </label>
                  <input
                    type="tel"
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="+1 (415) 555-0155"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Known Allergies (optional)
                </label>
                <input
                  type="text"
                  value={allergies}
                  onChange={(e) => setAllergies(e.target.value)}
                  placeholder="e.g., Penicillin, Latex, None"
                  className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                <span>{loading ? 'Creating Account...' : 'Register as Patient'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="mt-6 sm:mt-8 space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
                  <KeyRound className="w-4 h-4" />
                  <span>Account Recovery</span>
                </div>
                <h2 className="mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Reset your password
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter your account email to receive a 6-digit verification code.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.org"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full sm:flex-1 min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-60"
                >
                  {loading ? 'Sending...' : 'Send Reset Code'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('reset')}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  Have a code?
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="inline-flex items-center min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="mt-6 sm:mt-8 space-y-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Verify Reset Code
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter the 6-digit code sent to your email and choose a new password.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  6-Digit Verification Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password (8+ characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-60"
              >
                {loading ? 'Updating...' : 'Update Password'}
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="inline-flex items-center min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Back to Sign In
              </button>
            </form>
          )}

          <div className="mt-auto lg:mt-8 pt-6">
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
              <span className="break-words">{hospitalName || 'Siva Hospital'} — MediCare HMS</span>
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="self-start sm:self-auto py-1 font-medium text-sky-700 hover:underline text-left"
              >
                Privacy Policy &amp; Data Deletion
              </button>
            </div>
          </div>
        </div>
      </div>

      <PrivacyPolicyModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        hospitalName={hospitalName}
      />
    </div>
  );
}
