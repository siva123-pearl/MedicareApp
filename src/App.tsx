import React, { useEffect, useState } from 'react';
import { AuthPortal } from './components/auth/AuthPortal';
import { OfflineIndicator } from './components/common/PWAInstallButton';
import { DashboardShell, type NavSection } from './components/layout/DashboardShell';
import { AppointmentsView } from './components/views/AppointmentsView';
import { BillingBankView } from './components/views/BillingBankView';
import { DirectHomeView } from './components/views/DirectHomeView';
import { DoctorsDepartmentsView } from './components/views/DoctorsDepartmentsView';
import { NotificationsView } from './components/views/NotificationsView';
import { OverviewView } from './components/views/OverviewView';
import { PatientsView } from './components/views/PatientsView';
import { ProfileSettingsView } from './components/views/ProfileSettingsView';
import { StaffManagementView } from './components/views/StaffManagementView';
import { apiRequest, setAuthToken } from './lib/api';
import type {
  Appointment,
  AuthUser,
  BankAccount,
  Department,
  Doctor,
  HospitalSettings,
  Patient,
} from './types/medicare';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [bootstrapInfo, setBootstrapInfo] = useState({
    needsAdminSetup: false,
    passcodeConfigured: false,
    hospitalName: 'MediCare General Hospital',
  });

  const [user, setUser] = useState<AuthUser | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<Doctor | null>(null);
  const [patientProfile, setPatientProfile] = useState<Patient | null>(null);
  const [hospitalSettings, setHospitalSettings] = useState<HospitalSettings>({
    hospital_name: 'MediCare General Hospital',
    hospital_tagline: '',
    hospital_address: '',
    hospital_phone: '',
    hospital_email: '',
    default_tax_rate: '5',
    currency_symbol: '₹',
    announcement_banner: '',
  });

  const [publicDepts, setPublicDepts] = useState<Department[]>([]);
  const [publicDoctors, setPublicDoctors] = useState<Doctor[]>([]);
  const [publicBankAccounts, setPublicBankAccounts] = useState<BankAccount[]>([]);
  const [authViewMode, setAuthViewMode] = useState<'login' | 'register' | 'setup-admin' | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Cross-view modal states
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [preselectedDoctorId, setPreselectedDoctorId] = useState<number | null>(null);
  const [registerPatientOpen, setRegisterPatientOpen] = useState(false);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [preselectedAppointment, setPreselectedAppointment] = useState<Appointment | null>(null);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  const loadPublicHospital = async () => {
    try {
      const res = await apiRequest<{
        needsAdminSetup: boolean;
        passcodeConfigured: boolean;
        hospitalSettings: HospitalSettings;
        departments: Department[];
        doctors: Doctor[];
        bankAccounts?: BankAccount[];
      }>('/api/public/hospital');
      setBootstrapInfo({
        needsAdminSetup: res.needsAdminSetup,
        passcodeConfigured: res.passcodeConfigured,
        hospitalName: res.hospitalSettings.hospital_name,
      });
      setHospitalSettings(res.hospitalSettings);
      setPublicDepts(res.departments);
      setPublicDoctors(res.doctors);
      setPublicBankAccounts(res.bankAccounts || []);
    } catch {
      // Fallback cleanly
    } finally {
      setBooting(false);
    }
  };

  useEffect(() => {
    loadPublicHospital();
  }, []);

  const refreshSession = async () => {
    try {
      const data = await apiRequest<{
        user: AuthUser;
        doctorProfile: Doctor | null;
        patientProfile: Patient | null;
        hospitalSettings: HospitalSettings;
      }>('/api/auth/me');
      setUser(data.user);
      setDoctorProfile(data.doctorProfile);
      setPatientProfile(data.patientProfile);
      setHospitalSettings(data.hospitalSettings);
      const notifRes = await apiRequest<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(notifRes.unreadCount);
    } catch {
      // ignore
    }
  };

  const handleAuthenticated = (
    payload: {
      user: AuthUser;
      doctorProfile: Doctor | null;
      patientProfile: Patient | null;
      hospitalSettings: HospitalSettings;
    },
    isNewPatientRegistration = false
  ) => {
    setUser(payload.user);
    setDoctorProfile(payload.doctorProfile);
    setPatientProfile(payload.patientProfile);
    setHospitalSettings(payload.hospitalSettings);
    setAuthViewMode(null);
    if (isNewPatientRegistration && payload.user.role === 'patient') {
      setActiveSection('appointments');
      setBookModalOpen(true);
    } else {
      setActiveSection('overview');
    }
    apiRequest<{ unreadCount: number }>('/api/notifications')
      .then((r) => setUnreadNotifications(r.unreadCount))
      .catch(() => {});
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setDoctorProfile(null);
    setPatientProfile(null);
    setUnreadNotifications(0);
    setActiveSection('overview');
    setAuthViewMode(null);
    loadPublicHospital();
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500">Loading MediCare...</div>
      </div>
    );
  }

  if (!user) {
    if (authViewMode) {
      return (
        <AuthPortal
          needsAdminSetup={bootstrapInfo.needsAdminSetup}
          passcodeConfigured={bootstrapInfo.passcodeConfigured}
          hospitalName={bootstrapInfo.hospitalName}
          initialMode={authViewMode}
          onBackToHome={() => setAuthViewMode(null)}
          onAuthenticated={handleAuthenticated}
        />
      );
    }

    return (
      <>
        <DirectHomeView
          needsAdminSetup={bootstrapInfo.needsAdminSetup}
          hospitalSettings={hospitalSettings}
          departments={publicDepts}
          doctors={publicDoctors}
          bankAccounts={publicBankAccounts}
          onOpenAuth={(mode) => setAuthViewMode(mode)}
          onAuthenticated={handleAuthenticated}
          onNotify={notify}
        />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-3 rounded-lg shadow-lg border text-xs font-medium sm:max-w-sm ${
              toast.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-slate-900 border-slate-800 text-white'
            }`}
          >
            {toast.msg}
          </div>
        )}
        <OfflineIndicator />
      </>
    );
  }

  const primaryAction =
    user.role === 'patient' || user.role === 'receptionist' || user.role === 'admin'
      ? {
          label: 'Book Appointment',
          onClick: () => {
            setPreselectedDoctorId(null);
            setActiveSection('appointments');
            setBookModalOpen(true);
          },
        }
      : undefined;

  return (
    <>
      <DashboardShell
        user={user}
        hospitalSettings={hospitalSettings}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        unreadNotifications={unreadNotifications}
        onLogout={handleLogout}
        primaryAction={primaryAction}
      >
        {activeSection === 'overview' && (
          <OverviewView
            user={user}
            doctorProfile={doctorProfile}
            hospitalSettings={hospitalSettings}
            onNavigate={setActiveSection}
            onBookAppointment={() => {
              setPreselectedDoctorId(null);
              setActiveSection('appointments');
              setBookModalOpen(true);
            }}
            onRegisterPatient={() => {
              setActiveSection('patients');
              setRegisterPatientOpen(true);
            }}
            onCreateBill={() => {
              setPreselectedAppointment(null);
              setActiveSection('billing');
              setBillModalOpen(true);
            }}
            onRefreshUser={refreshSession}
            onNotify={notify}
          />
        )}

        {activeSection === 'appointments' && (
          <AppointmentsView
            user={user}
            hospitalSettings={hospitalSettings}
            bookModalOpen={bookModalOpen}
            preselectedDoctorId={preselectedDoctorId}
            onOpenBookModal={(doctorId) => {
              setPreselectedDoctorId(doctorId ?? null);
              setBookModalOpen(true);
            }}
            onCloseBookModal={() => {
              setBookModalOpen(false);
              setPreselectedDoctorId(null);
            }}
            onCreateBillForAppointment={(apt) => {
              setPreselectedAppointment(apt);
              setActiveSection('billing');
              setBillModalOpen(true);
            }}
            onRegisterNewPatient={() => {
              setBookModalOpen(false);
              setActiveSection('patients');
              setRegisterPatientOpen(true);
            }}
            onNotify={notify}
          />
        )}

        {activeSection === 'patients' && (
          <PatientsView
            user={user}
            registerModalOpen={registerPatientOpen}
            onOpenRegisterModal={() => setRegisterPatientOpen(true)}
            onCloseRegisterModal={() => setRegisterPatientOpen(false)}
            onNotify={notify}
          />
        )}

        {activeSection === 'doctors' && (
          <DoctorsDepartmentsView
            user={user}
            hospitalSettings={hospitalSettings}
            onBookWithDoctor={(docId) => {
              setPreselectedDoctorId(docId);
              setActiveSection('appointments');
              setBookModalOpen(true);
            }}
            onNotify={notify}
          />
        )}

        {activeSection === 'billing' && (
          <BillingBankView
            user={user}
            hospitalSettings={hospitalSettings}
            billModalOpen={billModalOpen}
            preselectedAppointment={preselectedAppointment}
            onOpenBillModal={() => {
              setPreselectedAppointment(null);
              setBillModalOpen(true);
            }}
            onCloseBillModal={() => {
              setBillModalOpen(false);
              setPreselectedAppointment(null);
            }}
            onNotify={notify}
          />
        )}

        {activeSection === 'staff' && user.role === 'admin' && (
          <StaffManagementView onNotify={notify} />
        )}

        {activeSection === 'notifications' && (
          <NotificationsView
            user={user}
            onUnreadChange={setUnreadNotifications}
            onNotify={notify}
          />
        )}

        {activeSection === 'settings' && (
          <ProfileSettingsView
            user={user}
            patientProfile={patientProfile}
            hospitalSettings={hospitalSettings}
            onRefreshSession={refreshSession}
            onAccountDeleted={handleLogout}
            onNotify={notify}
          />
        )}
      </DashboardShell>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-16 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 px-4 py-3 rounded-lg shadow-lg border text-xs font-medium sm:max-w-sm ${
            toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
      <OfflineIndicator />
    </>
  );
}
