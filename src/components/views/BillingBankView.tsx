import React, { useEffect, useState } from 'react';
import { CreditCard, Download, Landmark, Plus, Receipt, Search } from 'lucide-react';
import { apiRequest, downloadAuthorizedPdf } from '../../lib/api';
import type {
  Appointment,
  AuthUser,
  BankAccount,
  Bill,
  HospitalSettings,
  Patient,
} from '../../types/medicare';
import { EmptyState, Modal, StatusIndicator, TableSkeleton } from '../ui/Primitives';

interface BillingBankViewProps {
  user: AuthUser;
  hospitalSettings: HospitalSettings;
  billModalOpen: boolean;
  preselectedAppointment: Appointment | null;
  onOpenBillModal: () => void;
  onCloseBillModal: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function BillingBankView({
  user,
  hospitalSettings,
  billModalOpen,
  preselectedAppointment,
  onOpenBillModal,
  onCloseBillModal,
  onNotify,
}: BillingBankViewProps) {
  const sym = hospitalSettings.currency_symbol || '₹';
  const isAdmin = user.role === 'admin';
  const canCreateBill = user.role === 'admin' || user.role === 'receptionist';

  const [tab, setTab] = useState<'bills' | 'banks'>('bills');
  const [loading, setLoading] = useState(true);
  const [bills, setBills] = useState<Bill[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Create bill form
  const [billForm, setBillForm] = useState({
    patient_id: '',
    appointment_id: '',
    consultation_charge: '150',
    treatment_charge: '0',
    medicine_charge: '0',
    lab_charge: '0',
    service_charge: '0',
    discount: '0',
    tax_rate: hospitalSettings.default_tax_rate || '5',
    paid_amount: '0',
    payment_method: 'Bank Transfer',
    bank_account_id: '',
    notes: '',
  });

  // Payment update modal (Staff) & Client Pay Now modal (Patient)
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [clientPayBill, setClientPayBill] = useState<Bill | null>(null);
  const [clientPayAmount, setClientPayAmount] = useState('');
  const [clientPayMethod, setClientPayMethod] = useState('UPI');
  const [clientPayRef, setClientPayRef] = useState('');
  const [clientPayBankId, setClientPayBankId] = useState('');
  const [clientPayConfirmed, setClientPayConfirmed] = useState(false);

  // Bank Account modal (Admin only)
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<BankAccount | null>(null);
  const [bankForm, setBankForm] = useState({
    bank_name: '',
    account_holder: '',
    account_number: '',
    routing_or_ifsc: '',
    swift_code: '',
    branch_name: '',
    account_type: 'Current Account',
    upi_id: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [billRes, bankRes] = await Promise.all([
        apiRequest<{ bills: Bill[] }>('/api/bills'),
        apiRequest<{ bankAccounts: BankAccount[] }>('/api/bank-accounts'),
      ]);
      setBills(billRes.bills);
      setBankAccounts(bankRes.bankAccounts);

      if (canCreateBill) {
        const [patRes, aptRes] = await Promise.all([
          apiRequest<{ patients: Patient[] }>('/api/patients'),
          apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        ]);
        setPatients(patRes.patients);
        setAppointments(aptRes.appointments);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load billing records.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!billModalOpen) return;
    if (preselectedAppointment) {
      setBillForm((prev) => ({
        ...prev,
        patient_id: String(preselectedAppointment.patient_id),
        appointment_id: String(preselectedAppointment.id),
        consultation_charge: String(preselectedAppointment.consultation_fee ?? 150),
        bank_account_id: bankAccounts[0] ? String(bankAccounts[0].id) : '',
      }));
    } else if (bankAccounts[0] && !billForm.bank_account_id) {
      setBillForm((prev) => ({ ...prev, bank_account_id: String(bankAccounts[0].id) }));
    }
  }, [billModalOpen, preselectedAppointment, bankAccounts]);

  const subtotalPreview =
    (Number(billForm.consultation_charge) || 0) +
    (Number(billForm.treatment_charge) || 0) +
    (Number(billForm.medicine_charge) || 0) +
    (Number(billForm.lab_charge) || 0) +
    (Number(billForm.service_charge) || 0);
  const discountPreview = Math.min(Number(billForm.discount) || 0, subtotalPreview);
  const taxablePreview = Math.max(0, subtotalPreview - discountPreview);
  const taxPreview = taxablePreview * ((Number(billForm.tax_rate) || 0) / 100);
  const totalPreview = taxablePreview + taxPreview;

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          ...billForm,
          patient_id: Number(billForm.patient_id),
          appointment_id: billForm.appointment_id ? Number(billForm.appointment_id) : null,
          bank_account_id: billForm.bank_account_id ? Number(billForm.bank_account_id) : null,
        }),
      });
      onNotify('Invoice created and patient notified.');
      onCloseBillModal();
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create invoice.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentBill) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/bills/${paymentBill.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          paid_amount: Number(paymentAmount),
          payment_method: paymentMethod,
        }),
      });
      onNotify(`Payment recorded for ${paymentBill.bill_code}.`);
      setPaymentBill(null);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update payment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientPayInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientPayBill) return;
    if (clientPayMethod !== 'Cash' && !clientPayRef.trim()) {
      onNotify('Please enter your Transaction / UTR Reference Number.', 'error');
      return;
    }
    if (!clientPayConfirmed) {
      onNotify('Please confirm that you have completed the payment.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/bills/${clientPayBill.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(clientPayAmount),
          payment_method: clientPayMethod,
          payment_reference: clientPayRef.trim(),
          bank_account_id: clientPayBankId ? Number(clientPayBankId) : undefined,
        }),
      });
      onNotify(`Payment of ${sym}${clientPayAmount} recorded for ${clientPayBill.bill_code}.`);
      setClientPayBill(null);
      setClientPayRef('');
      setClientPayConfirmed(false);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to process payment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingBank) {
        await apiRequest(`/api/bank-accounts/${editingBank.id}`, {
          method: 'PATCH',
          body: JSON.stringify(bankForm),
        });
        onNotify('Bank account updated.');
      } else {
        await apiRequest('/api/bank-accounts', {
          method: 'POST',
          body: JSON.stringify(bankForm),
        });
        onNotify('Hospital bank account added.');
      }
      setBankModalOpen(false);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save bank account.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleBankActive = async (acc: BankAccount) => {
    try {
      await apiRequest(`/api/bank-accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !acc.is_active }),
      });
      onNotify(`${acc.bank_name} ${acc.is_active ? 'deactivated' : 'activated'}.`);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to toggle bank status.', 'error');
    }
  };

  const filteredBills = bills.filter((b) => {
    if (statusFilter !== 'All' && b.payment_status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      b.bill_code.toLowerCase().includes(q) ||
      b.patient_name.toLowerCase().includes(q) ||
      b.patient_code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
        <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'bills' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Invoices<span className="hidden sm:inline"> &amp; Billing</span> ({bills.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('banks')}
            className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'banks' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <span className="hidden sm:inline">Hospital </span>Bank Accounts ({bankAccounts.length})
          </button>
        </div>

        {tab === 'bills' ? (
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {['All', 'Unpaid', 'Partially Paid', 'Paid'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-52">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice or patient..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            {canCreateBill && (
              <button
                type="button"
                onClick={onOpenBillModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Create Bill</span>
              </button>
            )}
          </div>
        ) : (
          isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingBank(null);
                setBankForm({
                  bank_name: '',
                  account_holder: '',
                  account_number: '',
                  routing_or_ifsc: '',
                  swift_code: '',
                  branch_name: '',
                  account_type: 'Current Account',
                  upi_id: '',
                });
                setBankModalOpen(true);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Bank Account</span>
            </button>
          )
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : tab === 'bills' ? (
        filteredBills.length === 0 ? (
          <EmptyState
            title="No invoices found"
            description="Generated bills and itemized hospital invoices will appear here."
            actionLabel={canCreateBill ? 'Create Bill' : undefined}
            onAction={canCreateBill ? onOpenBillModal : undefined}
          />
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredBills.map((bill) => (
                <div
                  key={bill.id}
                  className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {bill.bill_code}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                        {bill.patient_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {bill.patient_code} · {String(bill.created_at).slice(0, 10)} ·{' '}
                        {bill.payment_method}
                      </div>
                    </div>
                    <div className="shrink-0">
                      <StatusIndicator status={bill.payment_status} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-400">Total Amount</div>
                      <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                        {sym}
                        {bill.total_amount.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Paid Amount</div>
                      <div className="font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
                        {sym}
                        {bill.paid_amount.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthorizedPdf(
                          `/api/bills/${bill.id}/invoice`,
                          `MediCare-Invoice-${bill.bill_code}.pdf`
                        ).catch((e) => onNotify(e.message, 'error'))
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                    {user.role === 'patient' && bill.payment_status !== 'Paid' && (
                      <button
                        type="button"
                        onClick={() => {
                          const rem = Math.max(
                            0,
                            Math.round((bill.total_amount - bill.paid_amount) * 100) / 100
                          );
                          setClientPayBill(bill);
                          setClientPayAmount(String(rem));
                          setClientPayMethod('UPI');
                          setClientPayRef('');
                          setClientPayBankId(
                            bankAccounts[0] ? String(bankAccounts[0].id) : ''
                          );
                          setClientPayConfirmed(false);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>Pay Now</span>
                      </button>
                    )}
                    {canCreateBill && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentBill(bill);
                          setPaymentAmount(String(bill.total_amount));
                          setPaymentMethod(bill.payment_method);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>Payment</span>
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
                    <th className="py-3 px-4">Invoice ID</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredBills.map((bill) => (
                    <tr key={bill.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-medium text-slate-900">
                          {bill.bill_code}
                        </div>
                        <div className="text-xs text-slate-500">
                          {String(bill.created_at).slice(0, 10)} · {bill.payment_method}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{bill.patient_name}</div>
                        <div className="text-xs font-mono text-slate-500">{bill.patient_code}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {sym}
                        {bill.total_amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {sym}
                        {bill.paid_amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={bill.payment_status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthorizedPdf(
                                `/api/bills/${bill.id}/invoice`,
                                `MediCare-Invoice-${bill.bill_code}.pdf`
                              ).catch((e) => onNotify(e.message, 'error'))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50 whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </button>
                          {user.role === 'patient' && bill.payment_status !== 'Paid' && (
                            <button
                              type="button"
                              onClick={() => {
                                const rem = Math.max(
                                  0,
                                  Math.round((bill.total_amount - bill.paid_amount) * 100) / 100
                                );
                                setClientPayBill(bill);
                                setClientPayAmount(String(rem));
                                setClientPayMethod('UPI');
                                setClientPayRef('');
                                setClientPayBankId(
                                  bankAccounts[0] ? String(bankAccounts[0].id) : ''
                                );
                                setClientPayConfirmed(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>Pay Now</span>
                            </button>
                          )}
                          {canCreateBill && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentBill(bill);
                                setPaymentAmount(String(bill.total_amount));
                                setPaymentMethod(bill.payment_method);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>Payment</span>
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
        )
      ) : (
        <div className="space-y-4">
          {!isAdmin && (
            <div className="p-3.5 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900">
              Official Hospital Remittance Accounts: use the bank account details, IFSC code, or
              UPI ID below when paying consultation deposits or hospital invoices.
            </div>
          )}

          {bankAccounts.length === 0 ? (
            <EmptyState
              title="No bank accounts configured"
              description="Administrators can register hospital remittance bank accounts here."
              actionLabel={isAdmin ? 'Add Bank Account' : undefined}
              onAction={isAdmin ? () => setBankModalOpen(true) : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bankAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-mono text-slate-500">
                          {acc.account_code} · {acc.account_type}
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-slate-900">
                          {acc.bank_name}
                        </h3>
                        <p className="text-xs text-slate-600">{acc.account_holder}</p>
                      </div>
                      <Landmark className="w-4 h-4 text-sky-600 shrink-0 mt-1" />
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <div className="text-slate-500">Account Number</div>
                        <div className="font-mono font-medium text-slate-900 mt-0.5 select-all break-all">
                          {acc.account_number || acc.masked_account_number}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">IFSC Code</div>
                        <div className="font-mono font-medium text-slate-900 mt-0.5 select-all break-all">
                          {acc.routing_or_ifsc || acc.masked_routing_or_ifsc}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">UPI ID / VPA</div>
                        <div className="font-mono font-medium text-sky-700 mt-0.5 select-all break-all">
                          {acc.upi_id || 'Not configured'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Branch</div>
                        <div className="text-slate-700 mt-0.5">{acc.branch_name || 'Main Branch'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Account Type</div>
                        <div className="text-slate-700 mt-0.5">{acc.account_type}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Status</div>
                        <div className="mt-0.5">
                          <StatusIndicator status={acc.is_active ? 'Active' : 'Inactive'} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBank(acc);
                          setBankForm({
                            bank_name: acc.bank_name,
                            account_holder: acc.account_holder,
                            account_number: acc.account_number || '',
                            routing_or_ifsc: acc.routing_or_ifsc || '',
                            swift_code: acc.swift_code || '',
                            branch_name: acc.branch_name || '',
                            account_type: acc.account_type || 'Current Account',
                            upi_id: acc.upi_id || '',
                          });
                          setBankModalOpen(true);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBankActive(acc)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        {acc.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Bill Modal */}
      <Modal
        open={billModalOpen}
        onClose={onCloseBillModal}
        title="Generate Patient Invoice"
        subtitle="Totals, discounts, and tax are verified server-side."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateBill} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Patient</label>
              <select
                required
                value={billForm.patient_id}
                onChange={(e) => setBillForm({ ...billForm, patient_id: e.target.value })}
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
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Linked Appointment (optional)
              </label>
              <select
                value={billForm.appointment_id}
                onChange={(e) => setBillForm({ ...billForm, appointment_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Direct / Walk-in Billing</option>
                {appointments
                  .filter((a) => !billForm.patient_id || String(a.patient_id) === billForm.patient_id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.appointment_code} — {a.appointment_date} ({a.doctor_name})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              ['Consultation', 'consultation_charge'],
              ['Treatment', 'treatment_charge'],
              ['Medicine', 'medicine_charge'],
              ['Laboratory', 'lab_charge'],
              ['Services', 'service_charge'],
            ].map(([label, key]) => (
              <div key={key}>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {label} ({sym})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={(billForm as any)[key]}
                  onChange={(e) => setBillForm({ ...billForm, [key]: e.target.value })}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Discount ({sym})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={billForm.discount}
                onChange={(e) => setBillForm({ ...billForm, discount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tax (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.1"
                value={billForm.tax_rate}
                onChange={(e) => setBillForm({ ...billForm, tax_rate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Paid Now ({sym})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={billForm.paid_amount}
                onChange={(e) => setBillForm({ ...billForm, paid_amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Method</label>
              <select
                value={billForm.payment_method}
                onChange={(e) => setBillForm({ ...billForm, payment_method: e.target.value })}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option>UPI</option>
                <option>Bank Transfer</option>
                <option>Card</option>
                <option>Cash</option>
                <option>Insurance</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Remittance Bank Account
              </label>
              <select
                value={billForm.bank_account_id}
                onChange={(e) => setBillForm({ ...billForm, bank_account_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">None</option>
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bank_name} ({b.masked_account_number})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={billForm.notes}
                onChange={(e) => setBillForm({ ...billForm, notes: e.target.value })}
                placeholder="Billing memo or insurance reference..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
              <span>
                Subtotal: <strong className="font-mono text-slate-900">{sym}{subtotalPreview.toFixed(2)}</strong>
              </span>
              <span>
                Tax: <strong className="font-mono text-slate-900">{sym}{taxPreview.toFixed(2)}</strong>
              </span>
            </div>
            <div className="text-sm font-semibold text-slate-900">
              Final Total: <span className="font-mono">{sym}{totalPreview.toFixed(2)}</span>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              onClick={onCloseBillModal}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
            >
              {submitting ? 'Generating...' : 'Issue Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentBill)}
        onClose={() => setPaymentBill(null)}
        title={`Update Payment — ${paymentBill?.bill_code}`}
        subtitle={`Total Due: ${sym}${paymentBill?.total_amount.toFixed(2) || '0.00'}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Total Paid Amount ({sym})
            </label>
            <input
              type="number"
              required
              min={0}
              max={paymentBill?.total_amount}
              step="0.01"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option>UPI</option>
              <option>Bank Transfer</option>
              <option>Card</option>
              <option>Cash</option>
              <option>Insurance</option>
            </select>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => setPaymentBill(null)}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
            >
              {submitting ? 'Updating...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Client / Patient Pay Now Modal */}
      <Modal
        open={Boolean(clientPayBill)}
        onClose={() => setClientPayBill(null)}
        title={`Pay Invoice — ${clientPayBill?.bill_code}`}
        subtitle={`Remaining Balance: ${sym}${
          clientPayBill
            ? Math.max(0, clientPayBill.total_amount - clientPayBill.paid_amount).toFixed(2)
            : '0.00'
        }`}
        maxWidth="max-w-xl"
      >
        {clientPayBill && (
          <form onSubmit={handleClientPayInvoice} className="space-y-4">
            {bankAccounts.length > 0 && (
              <div className="p-3.5 bg-sky-50/70 border border-sky-200 rounded-lg space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-sky-700" />
                    <span>Original Hospital Bank Account</span>
                  </span>
                  {bankAccounts.length > 1 && (
                    <select
                      value={clientPayBankId}
                      onChange={(e) => setClientPayBankId(e.target.value)}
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
                {(() => {
                  const chosen =
                    bankAccounts.find((b) => String(b.id) === clientPayBankId) || bankAccounts[0];
                  if (!chosen) return null;
                  return (
                    <div className="bg-white border border-sky-100 rounded p-2.5 space-y-1.5 font-mono text-[11px]">
                      <div>
                        <span className="text-slate-500 font-sans">Bank: </span>
                        <span className="font-semibold text-slate-900">
                          {chosen.bank_name} ({chosen.account_holder})
                        </span>
                      </div>
                      <div className="break-all">
                        <span className="text-slate-500 font-sans">A/C: </span>
                        <span className="font-semibold select-all">
                          {chosen.account_number || chosen.masked_account_number}
                        </span>{' '}
                        · <span className="text-slate-500 font-sans">IFSC: </span>
                        <span className="font-semibold select-all">
                          {chosen.routing_or_ifsc || chosen.masked_routing_or_ifsc}
                        </span>
                      </div>
                      {chosen.upi_id && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                          <span className="break-all">
                            <span className="text-slate-500 font-sans">UPI ID: </span>
                            <span className="font-semibold text-sky-800 select-all">
                              {chosen.upi_id}
                            </span>
                          </span>
                          <a
                            href={`upi://pay?pa=${encodeURIComponent(chosen.upi_id)}&pn=${encodeURIComponent(chosen.account_holder)}&am=${Number(clientPayAmount) || 0}&cu=INR&tn=${encodeURIComponent(clientPayBill.bill_code)}`}
                            className="font-sans inline-flex items-center justify-center px-2.5 py-1 bg-sky-600 text-white rounded text-[11px] hover:bg-sky-700 whitespace-nowrap w-fit"
                          >
                            Pay via UPI App
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()}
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
                  max={Math.max(1, clientPayBill.total_amount - clientPayBill.paid_amount)}
                  value={clientPayAmount}
                  onChange={(e) => setClientPayAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={clientPayMethod}
                  onChange={(e) => setClientPayMethod(e.target.value)}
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
                {clientPayMethod === 'Cash'
                  ? 'Receipt Reference (Optional)'
                  : 'Transaction ID / UTR Reference Number *'}
              </label>
              <input
                type="text"
                required={clientPayMethod !== 'Cash'}
                value={clientPayRef}
                onChange={(e) => setClientPayRef(e.target.value)}
                placeholder="e.g. UPI428910442190"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg cursor-pointer text-xs text-slate-800">
              <input
                type="checkbox"
                checked={clientPayConfirmed}
                onChange={(e) => setClientPayConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <span>
                I confirm that I have paid{' '}
                <strong className="font-mono">
                  {sym}
                  {clientPayAmount}
                </strong>{' '}
                to proceed.
              </span>
            </label>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setClientPayBill(null)}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Processing...' : 'Submit Payment & Continue'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Admin Bank Account Modal */}
      <Modal
        open={bankModalOpen}
        onClose={() => setBankModalOpen(false)}
        title={editingBank ? `Edit Bank Account — ${editingBank.account_code}` : 'Add Hospital Bank Account'}
      >
        <form onSubmit={handleSaveBank} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bank Name</label>
              <input
                type="text"
                required
                value={bankForm.bank_name}
                onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Account Holder
              </label>
              <input
                type="text"
                required
                value={bankForm.account_holder}
                onChange={(e) => setBankForm({ ...bankForm, account_holder: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Account Number
              </label>
              <input
                type="text"
                required
                value={bankForm.account_number}
                onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Routing / IFSC Code
              </label>
              <input
                type="text"
                required
                value={bankForm.routing_or_ifsc}
                onChange={(e) => setBankForm({ ...bankForm, routing_or_ifsc: e.target.value })}
                placeholder="e.g. SBIN0000800"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              UPI ID / VPA (for direct UPI patient payments)
            </label>
            <input
              type="text"
              value={bankForm.upi_id}
              onChange={(e) => setBankForm({ ...bankForm, upi_id: e.target.value })}
              placeholder="e.g. 9952421328@upi or hospital@sbi"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SWIFT</label>
              <input
                type="text"
                value={bankForm.swift_code}
                onChange={(e) => setBankForm({ ...bankForm, swift_code: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
              <input
                type="text"
                value={bankForm.branch_name}
                onChange={(e) => setBankForm({ ...bankForm, branch_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
              <input
                type="text"
                value={bankForm.account_type}
                onChange={(e) => setBankForm({ ...bankForm, account_type: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBankModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700"
            >
              {submitting ? 'Saving...' : editingBank ? 'Update Account' : 'Add Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
