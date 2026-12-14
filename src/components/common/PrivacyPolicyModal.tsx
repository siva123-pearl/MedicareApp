import React from 'react';
import { ExternalLink, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { resolveApiUrl } from '../../lib/api';
import { Modal } from '../ui/Primitives';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
  hospitalName: string;
  contactEmail?: string;
}

export function PrivacyPolicyModal({
  open,
  onClose,
  hospitalName,
  contactEmail,
}: PrivacyPolicyModalProps) {
  const displayName = hospitalName || 'Siva Hospital';
  const privacyUrl = resolveApiUrl('/privacy-policy');
  const deleteUrl = resolveApiUrl('/delete-account');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Privacy Policy — ${displayName}`}
      subtitle="MediCare HMS Data Handling, Security & Account Deletion"
      maxWidth="max-w-2xl"
    >
      <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
        <p>
          <strong>{displayName} — MediCare HMS</strong> collects only the information needed to
          register patients, schedule physician visits, manage clinical notes, and issue hospital
          invoices.
        </p>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 uppercase tracking-wide">
            <ShieldCheck className="w-4 h-4 text-sky-600" />
            <span>1. Information Collected</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600">
            <li>
              <strong>Account &amp; Profile:</strong> Name, email address, phone number, role, and
              optional patient demographics (date of birth, gender, blood group, address, emergency
              contact, allergies).
            </li>
            <li>
              <strong>Visits &amp; Clinical Records:</strong> Department, physician, scheduled slot,
              visit reason, consultation notes, and prescriptions.
            </li>
            <li>
              <strong>Billing &amp; UPI Payments:</strong> Itemized charges, advance deposits,
              invoice numbers, and user-submitted UPI/UTR transaction references.
            </li>
          </ul>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 uppercase tracking-wide">
            <Lock className="w-4 h-4 text-emerald-600" />
            <span>2. Encryption &amp; Payment Protection</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600">
            <li>
              All communication with the MediCare HMS backend uses HTTPS/TLS encryption in transit.
            </li>
            <li>Passwords are hashed with bcrypt and are never stored in plain text.</li>
            <li>
              UPI and bank transfers are completed directly through your banking or UPI app; we do
              not store UPI PINs, bank passwords, or full card numbers.
            </li>
            <li>
              We never sell or share patient data with third-party advertisers.
            </li>
          </ul>
        </div>

        <div className="bg-rose-50/60 border border-rose-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-900 uppercase tracking-wide">
            <Trash2 className="w-4 h-4 text-rose-600" />
            <span>3. Account &amp; Data Deletion</span>
          </div>
          <p className="text-xs text-rose-900/90">
            Signed-in users can permanently delete their account anytime under{' '}
            <strong>Profile &amp; Settings &rarr; Delete Account</strong> after confirming their
            current password.
            {contactEmail ? (
              <>
                {' '}
                You may also email{' '}
                <a href={`mailto:${contactEmail}`} className="underline font-medium">
                  {contactEmail}
                </a>{' '}
                to request deletion.
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <a
              href={privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium"
            >
              <span>Full Privacy Policy Page</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
            <a
              href={deleteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline font-medium"
            >
              <span>Account Deletion Info</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
