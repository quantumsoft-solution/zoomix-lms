import * as React from 'react';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-10 px-4">
      <svg width="120" height="84" viewBox="0 0 120 84" fill="none" aria-hidden className="mb-2">
        <rect x="14" y="14" width="92" height="60" rx="10" stroke="var(--border-strong)" strokeWidth="1.75" />
        <path d="M14 30h92" stroke="var(--border-strong)" strokeWidth="1.75" />
        <circle cx="26" cy="22" r="2.5" fill="var(--primary-200)" />
        <circle cx="35" cy="22" r="2.5" fill="var(--primary-200)" />
        <rect x="28" y="42" width="40" height="6" rx="3" fill="var(--primary-100)" />
        <rect x="28" y="54" width="62" height="6" rx="3" fill="var(--surface-2)" stroke="var(--border)" />
        <circle cx="94" cy="18" r="10" fill="var(--accent-500)" opacity=".8" />
      </svg>
      <h3 className="text-h3 font-semibold">{title}</h3>
      {description ? <p className="text-muted max-w-sm">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
