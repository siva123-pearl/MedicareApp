import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, downloadAuthorizedPdf } from '../../lib/api';
import type {
  AdminReport,
  Appointment,
  AuthUser,
  BankAccount,
  Bill,
  DailyReport,
  Doctor,
  HospitalSettings,
} from '../../types/medicare';
import type { NavSection } from '../layout/DashboardShell';
import { EmptyState, MetricCard, StatusIndicator, TableSkeleton } from '../ui/Primitives';

interface OverviewViewProps {
  user: AuthUser;
  doctorProfile: Doctor | null;
  hospitalSettings: HospitalSettings;
  onNavigate: (section: NavSection) => void;
  onBookAppointment: () => void;
  onRegisterPatient: () => void;
  onCreateBill: () => void;
  onRefreshUser: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function OverviewView({
  user,
  doctorProfile,
  hospitalSettings,
  onNavigate,
  onBookAppointment,
  onRegisterPatient,
  onCreateBill,
  onRefreshUser,
  onNotify,
}: OverviewViewProps) {
  const sym = hospitalSettings.currency_symbol || '₹';
  const [loading, setLoading] = useState(true);
  const [adminReport, setAdminReport] = useState<AdminReport | null>(null);
  const [dailyReport, setDailyReport] = useState<DailyReport | null>(null);
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [updatingAvailability, setUpdatingAvailability] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      if (user.role === 'admin') {
        const [rep, appts] = await Promise.all([
          apiRequest<AdminReport>('/api/reports/admin'),
          apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        ]);
        setAdminReport(rep);
        setAppointments(appts.appointments.slice(0, 6));
      } else if (user.role === 'doctor') {
        const appts = await apiRequest<{ appointments: Appointment[] }>('/api/appointments');
        setAppointments(appts.appointments);
      } else if (user.role === 'receptionist') {
        const [daily, banks] = await Promise.all([
          apiRequest<DailyReport>(`/api/reports/daily?date=${reportDate}`),
          apiRequest<{ bankAccounts: BankAccount[] }>('/api/bank-accounts'),
        ]);
        setDailyReport(daily);
        setBankAccounts(banks.bankAccounts);
      } else if (user.role === 'patient') {
        const [appts, billRes] = await Promise.all([
          apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
          apiRequest<{ bills: Bill[] }>('/api/bills'),
        ]);
        setAppointments(appts.appointments);
        setBills(billRes.bills);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load dashboard overview.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user.role, reportDate]);

  const handleDoctorStatusChange = async (nextStatus: Doctor['availability_status']) => {
    if (!doctorProfile) return;
    setUpdatingAvailability(true);
    try {
      await apiRequest(`/api/doctors/${doctorProfile.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ availability_status: nextStatus }),
      });
      onRefreshUser();
      onNotify(`Availability updated to ${nextStatus}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    } finally {
      setUpdatingAvailability(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <TableSkeleton rows={5} cols={4} />
      </div>
    );
  }

  // ADMIN OVERVIEW
  if (user.role === 'admin' && adminReport) {
    const { totals, monthlyRevenue, departmentAppointments } = adminReport;
    return (
      <div className="space-y-6 sm:space-y-8">
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard
            label="Total Patients"
            value={totals.totalPatients}
            subtext={`${totals.totalDepartments} active departments`}
          />
          <MetricCard
            label="Clinical & Front-Desk Staff"
            value={totals.totalDoctors + totals.totalReceptionists}
            subtext={`${totals.totalDoctors} Physicians · ${totals.totalReceptionists} Receptionists`}
          />
          <MetricCard
            label="Appointments"
            value={totals.totalAppointments}
            subtext={`${totals.pendingAppointments} Pending · ${totals.confirmedAppointments} Confirmed · ${totals.completedAppointments} Done`}
          />
          <MetricCard
            label="Collected Revenue"
            value={`${sym}${totals.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            subtext={`${totals.unpaidBillsCount} unpaid/partial (${sym}${totals.outstandingBalance.toFixed(2)} due)`}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Monthly Revenue & Billed Volume</h2>
                <p className="text-xs text-slate-500">Collected payments vs. total billed invoices</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="text-xs font-medium text-sky-700 hover:underline whitespace-nowrap"
              >
                View Billing
              </button>
            </div>
            {monthlyRevenue.length === 0 ? (
              <div className="h-56 sm:h-64 flex items-center justify-center text-xs text-slate-500 text-center">
                No billing records yet. Create a patient bill to populate revenue analytics.
              </div>
            ) : (
              <div className="h-56 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={monthlyRevenue} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis width={42} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        borderColor: '#cbd5e1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="billed" name="Total Billed" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collected" name="Collected" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Department-Wise Appointments</h2>
                <p className="text-xs text-slate-500">Total and completed visits per specialty</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('doctors')}
                className="text-xs font-medium text-sky-700 hover:underline whitespace-nowrap"
              >
                Manage Departments
              </button>
            </div>
            {departmentAppointments.length === 0 ? (
              <div className="h-56 sm:h-64 flex items-center justify-center text-xs text-slate-500">
                No departments configured yet.
              </div>
            ) : (
              <div className="h-56 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={departmentAppointments} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="department" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis width={34} allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        borderColor: '#cbd5e1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="total" name="Total Visits" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="completed" name="Completed" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent Hospital Appointments</h2>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              View All
            </button>
          </div>
          {appointments.length === 0 ? (
            <EmptyState
              title="No appointments recorded"
              description="Schedule the first patient consultation or add doctors and departments first."
              actionLabel="Book Appointment"
              onAction={onBookAppointment}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="md:hidden divide-y divide-slate-100">
                {appointments.map((apt) => (
                  <div key={apt.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono text-slate-500">{apt.appointment_code}</div>
                        <div className="font-semibold text-sm text-slate-900">{apt.patient_name}</div>
                      </div>
                      <StatusIndicator status={apt.status} />
                    </div>
                    <div className="text-xs text-slate-600">
                      {apt.doctor_name} · {apt.department_name}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-500 tabular-nums">
                        {apt.appointment_date} · {apt.time_slot}
                      </span>
                      {apt.bill_payment_status && (
                        <span className="font-mono text-[11px]">
                          {apt.bill_payment_status === 'Paid' ? (
                            <span className="text-emerald-700 font-medium">Paid {sym}{apt.bill_paid_amount}</span>
                          ) : apt.bill_payment_status === 'Partially Paid' ? (
                            <span className="text-amber-700 font-medium">Partial ({sym}{apt.bill_paid_amount}/{sym}{apt.bill_total_amount})</span>
                          ) : (
                            <span className="text-rose-700">Unpaid</span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Patient</th>
                      <th className="py-3 px-4">Physician</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Schedule</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {appointments.map((apt) => (
                      <tr key={apt.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">{apt.appointment_code}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">{apt.patient_name}</td>
                        <td className="py-3 px-4 text-slate-700">{apt.doctor_name}</td>
                        <td className="py-3 px-4 text-slate-600">{apt.department_name}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {apt.appointment_date} · {apt.time_slot}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={apt.status} />
                          {apt.bill_payment_status && (
                            <div className="mt-1 text-[11px] font-mono">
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // DOCTOR OVERVIEW
  if (user.role === 'doctor') {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todays = appointments.filter((a) => a.appointment_date === todayStr && a.status !== 'Cancelled');
    const pendingCount = appointments.filter((a) => a.status === 'Pending').length;
    const confirmedCount = appointments.filter((a) => a.status === 'Confirmed').length;
    const completedCount = appointments.filter((a) => a.status === 'Completed').length;

    return (
      <div className="space-y-6 sm:space-y-8">
        <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {doctorProfile?.department_name || 'Clinical Department'} ·{' '}
              <span className="font-mono">{doctorProfile?.doctor_code}</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{user.name}</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {doctorProfile?.specialization} · {doctorProfile?.qualification} ·{' '}
              {doctorProfile?.experience_years} yrs experience
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
            <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Clinic Status:
            </label>
            <select
              disabled={updatingAvailability}
              value={doctorProfile?.availability_status || 'Available'}
              onChange={(e) =>
                handleDoctorStatusChange(e.target.value as Doctor['availability_status'])
              }
              className="w-full sm:w-auto px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-sky-600"
            >
              <option value="Available">Available</option>
              <option value="In Consultation">In Consultation</option>
              <option value="On Leave">On Leave</option>
              <option value="Unavailable">Unavailable</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard label="Today's Schedule" value={todays.length} subtext={todayStr} />
          <MetricCard label="Pending Requests" value={pendingCount} subtext="Awaiting confirmation" />
          <MetricCard label="Confirmed Visits" value={confirmedCount} subtext="Upcoming consultations" />
          <MetricCard label="Completed Visits" value={completedCount} subtext="Documented consultations" />
        </div>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Assigned Appointments</h2>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              Open Full Schedule
            </button>
          </div>
          {appointments.length === 0 ? (
            <EmptyState
              title="No assigned appointments"
              description="Appointments booked with you by patients or reception will appear here."
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="md:hidden divide-y divide-slate-100">
                {appointments.slice(0, 8).map((apt) => (
                  <div key={apt.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono text-slate-500">
                          {apt.appointment_code} · {apt.patient_code}
                        </div>
                        <div className="font-semibold text-sm text-slate-900">{apt.patient_name}</div>
                      </div>
                      <StatusIndicator status={apt.status} />
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">{apt.reason}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-600 tabular-nums">
                        {apt.appointment_date} · {apt.time_slot}
                      </span>
                      {apt.bill_payment_status && (
                        <span className="font-mono text-[11px]">
                          {apt.bill_payment_status === 'Paid' ? (
                            <span className="text-emerald-700 font-medium">Paid {sym}{apt.bill_paid_amount}</span>
                          ) : apt.bill_payment_status === 'Partially Paid' ? (
                            <span className="text-amber-700 font-medium">Partial ({sym}{apt.bill_paid_amount}/{sym}{apt.bill_total_amount})</span>
                          ) : (
                            <span className="text-rose-700">Unpaid</span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Patient</th>
                      <th className="py-3 px-4">Reason</th>
                      <th className="py-3 px-4">Date & Time</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {appointments.slice(0, 8).map((apt) => (
                      <tr key={apt.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">{apt.appointment_code}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{apt.patient_name}</div>
                          <div className="text-xs font-mono text-slate-500">{apt.patient_code}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{apt.reason}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                          {apt.appointment_date} · {apt.time_slot}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={apt.status} />
                          {apt.bill_payment_status && (
                            <div className="mt-1 text-[11px] font-mono">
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // RECEPTIONIST OVERVIEW
  if (user.role === 'receptionist' && dailyReport) {
    return (
      <div className="space-y-6 sm:space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Front-Desk Operations</h2>
            <p className="text-xs text-slate-500">
              Register patients, coordinate appointments, and issue itemized invoices.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRegisterPatient}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Register Patient
            </button>
            <button
              type="button"
              onClick={onBookAppointment}
              className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
            >
              Book Appointment
            </button>
            <button
              type="button"
              onClick={onCreateBill}
              className="px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
            >
              Create Bill
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard
            label="Daily Appointments"
            value={dailyReport.summary.total}
            subtext={`${dailyReport.summary.confirmed} Confirmed · ${dailyReport.summary.pending} Pending`}
          />
          <MetricCard
            label="Completed Today"
            value={dailyReport.summary.completed}
            subtext={`${dailyReport.summary.cancelled} Cancelled`}
          />
          <MetricCard
            label="Registered Patients"
            value={dailyReport.summary.totalPatients}
            subtext="Total hospital directory"
          />
          <MetricCard
            label="Open Invoices"
            value={dailyReport.summary.unpaidBills}
            subtext="Unpaid or partially paid"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          <div className="min-w-0 lg:col-span-2 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-semibold text-slate-900">Daily Appointment Report</h3>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            {dailyReport.appointments.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No appointments scheduled for {reportDate}.
              </p>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {dailyReport.appointments.map((apt) => (
                    <div key={apt.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-sky-700 tabular-nums">
                          {apt.time_slot}
                        </span>
                        <StatusIndicator status={apt.status} />
                      </div>
                      <div className="text-sm font-medium text-slate-900">{apt.patient_name}</div>
                      <div className="text-xs text-slate-500">
                        {apt.patient_phone || apt.patient_code} · {apt.doctor_name} ({apt.department_name})
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pr-3">Time</th>
                        <th className="py-2.5 px-3">Patient</th>
                        <th className="py-2.5 px-3">Doctor</th>
                        <th className="py-2.5 pl-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {dailyReport.appointments.map((apt) => (
                        <tr key={apt.id}>
                          <td className="py-2.5 pr-3 font-mono text-xs text-slate-700 tabular-nums">
                            {apt.time_slot}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900">{apt.patient_name}</div>
                            <div className="text-xs text-slate-500">{apt.patient_phone || apt.patient_code}</div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {apt.doctor_name}
                            <span className="text-xs text-slate-400"> · {apt.department_name}</span>
                          </td>
                          <td className="py-2.5 pl-3">
                            <StatusIndicator status={apt.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="min-w-0 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-900">Hospital Bank Accounts</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Masked account references for patient payment guidance.
            </p>
            <div className="mt-4 divide-y divide-slate-100">
              {bankAccounts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No active bank accounts configured.</p>
              ) : (
                bankAccounts.map((acc) => (
                  <div key={acc.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="text-xs font-semibold text-slate-900">{acc.bank_name}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{acc.account_holder}</div>
                    <div className="mt-1 font-mono text-xs text-slate-700 tabular-nums break-all">
                      Acct: {acc.masked_account_number} · Routing: {acc.masked_routing_or_ifsc}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PATIENT OVERVIEW
  const activeAppointments = appointments.filter(
    (a) => a.status === 'Pending' || a.status === 'Confirmed'
  );
  const completedVisits = appointments.filter((a) => a.status === 'Completed');
  const outstandingAmount = bills
    .filter((b) => b.payment_status !== 'Paid')
    .reduce((sum, b) => sum + Math.max(0, b.total_amount - b.paid_amount), 0);

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard
          label="Upcoming Appointments"
          value={activeAppointments.length}
          subtext="Pending or confirmed"
        />
        <MetricCard
          label="Completed Visits"
          value={completedVisits.length}
          subtext="Consultations on file"
        />
        <MetricCard
          label="Total Invoices"
          value={bills.length}
          subtext="PDF downloads available"
        />
        <MetricCard
          label="Outstanding Balance"
          value={`${sym}${outstandingAmount.toFixed(2)}`}
          subtext={outstandingAmount === 0 ? 'All bills settled' : 'Balance remaining'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <div className="min-w-0 bg-white border border-slate-200 rounded-lg p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Your Appointments</h2>
            <button
              type="button"
              onClick={onBookAppointment}
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              Book New
            </button>
          </div>
          {appointments.length === 0 ? (
            <EmptyState
              title="No appointments yet"
              description="Browse our specialists and reserve a consultation time slot."
              actionLabel="Book Appointment"
              onAction={onBookAppointment}
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {appointments.slice(0, 5).map((apt) => (
                <div key={apt.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{apt.doctor_name}</div>
                    <div className="text-xs text-slate-500">
                      {apt.department_name} ·{' '}
                      <span className="font-mono tabular-nums">
                        {apt.appointment_date} {apt.time_slot}
                      </span>
                    </div>
                  </div>
                  <div className="sm:text-right flex sm:block items-center justify-between gap-2">
                    <StatusIndicator status={apt.status} />
                    {apt.bill_payment_status && (
                      <div className="sm:mt-0.5 text-[11px] font-mono">
                        {apt.bill_payment_status === 'Paid' ? (
                          <span className="text-emerald-700 font-medium">Paid {sym}{apt.bill_paid_amount}</span>
                        ) : apt.bill_payment_status === 'Partially Paid' ? (
                          <span className="text-amber-700 font-medium">Partially Paid ({sym}{apt.bill_paid_amount} of {sym}{apt.bill_total_amount})</span>
                        ) : (
                          <span className="text-rose-700">Unpaid</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 bg-white border border-slate-200 rounded-lg p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Recent Invoices</h2>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              View All Bills
            </button>
          </div>
          {bills.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No invoices have been issued to your account yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {bills.slice(0, 5).map((bill) => (
                <div key={bill.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
                  <div>
                    <div className="text-sm font-mono font-medium text-slate-900">{bill.bill_code}</div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>
                        Total: <span className="font-mono tabular-nums">{sym}{bill.total_amount.toFixed(2)}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator status={bill.payment_status} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthorizedPdf(
                        `/api/bills/${bill.id}/invoice`,
                        `MediCare-Invoice-${bill.bill_code}.pdf`
                      ).catch((e) => onNotify(e.message, 'error'))
                    }
                    className="w-full sm:w-auto px-3 py-1.5 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap text-center"
                  >
                    Download PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
