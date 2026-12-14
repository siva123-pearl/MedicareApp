import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MinusCircle,
  X,
  XCircle,
} from 'lucide-react';

export function MediCareLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <img
        src="/src/assets/images/siva_hospital_logo_1796965572007.jpg"
        alt="Hospital Appointment Logo"
        referrerPolicy="no-referrer"
        className="w-9 h-9 rounded-lg object-cover border border-sky-100 shadow-xs shrink-0"
      />
      {!compact && (
        <span className="font-semibold text-lg tracking-tight text-slate-900 whitespace-nowrap">
          MediCare
        </span>
      )}
    </div>
  );
}

export function StatusIndicator({ status }: { status: string }) {
  const normalized = status.toLowerCase();

  let colorClass = 'text-slate-600';
  let Icon = MinusCircle;

  if (
    normalized === 'confirmed' ||
    normalized === 'completed' ||
    normalized === 'paid' ||
    normalized === 'available' ||
    normalized === 'active'
  ) {
    colorClass = 'text-emerald-700';
    Icon = CheckCircle2;
  } else if (
    normalized === 'pending' ||
    normalized === 'partially paid' ||
    normalized === 'in consultation'
  ) {
    colorClass = 'text-amber-700';
    Icon = Clock;
  } else if (
    normalized === 'cancelled' ||
    normalized === 'unpaid' ||
    normalized === 'unavailable' ||
    normalized === 'inactive'
  ) {
    colorClass = 'text-rose-700';
    Icon = XCircle;
  } else if (normalized === 'on leave') {
    colorClass = 'text-slate-600';
    Icon = AlertCircle;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function MetricCard({
  label,
  value,
  subtext,
}: {
  label: string;
  value: string | number;
  subtext?: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-5 min-w-0">
      <div className="text-xs font-medium text-slate-500 truncate">{label}</div>
      <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight break-words">
        {value}
      </div>
      {subtext && <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 leading-snug">{subtext}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div
        className={`w-full ${maxWidth} bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl shadow-lg max-h-[92dvh] sm:max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h2 id="modal-title" className="text-sm sm:text-base font-semibold text-slate-900 break-words">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 leading-snug">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center -mr-1.5 -mt-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto pb-safe">{children}</div>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div key={rIdx} className="flex items-center gap-4 px-5 py-3.5 animate-pulse">
            {Array.from({ length: cols }).map((__, cIdx) => (
              <div
                key={cIdx}
                className="h-3.5 bg-slate-200/80 rounded flex-1"
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
