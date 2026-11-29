'use client';
import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function Modal({
  title,
  description,
  children,
  footer,
  closeLabel,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  closeLabel: string;
  className?: string;
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-ink-950/40 data-[state=open]:animate-in" />
      <D.Content
        className={cn(
          'fixed z-50 top-1/2 start-1/2 -translate-y-1/2 ltr:-translate-x-1/2 rtl:translate-x-1/2 w-[calc(100vw-32px)] max-w-[560px] max-h-[90vh] overflow-y-auto bg-surface rounded-lg shadow-lg border border-border p-6',
          className,
        )}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-1">
            <D.Title className="text-h2 font-semibold">{title}</D.Title>
            {description ? <D.Description className="text-muted mt-1">{description}</D.Description> : null}
          </div>
          <D.Close aria-label={closeLabel} className="size-8 grid place-items-center rounded-md text-muted hover:bg-surface-2">
            <X className="size-[18px]" />
          </D.Close>
        </div>
        {children}
        {footer ? <div className="flex flex-wrap justify-end gap-2.5 mt-6">{footer}</div> : null}
      </D.Content>
    </D.Portal>
  );
}

/** End-side drawer (left in RTL), 480px. */
export function Drawer({
  title,
  children,
  closeLabel,
  footer,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  closeLabel: string;
  footer?: React.ReactNode;
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-ink-950/40" />
      <D.Content className="fixed z-50 inset-y-0 end-0 w-full max-w-[480px] bg-surface border-s border-border shadow-lg flex flex-col">
        <div className="flex items-center gap-3 h-16 px-5 border-b border-border">
          <D.Title className="text-h3 font-semibold flex-1">{title}</D.Title>
          <D.Close aria-label={closeLabel} className="size-9 grid place-items-center rounded-md text-muted hover:bg-surface-2">
            <X className="size-[18px]" />
          </D.Close>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer ? <div className="border-t border-border p-4 flex gap-2.5 justify-end">{footer}</div> : null}
      </D.Content>
    </D.Portal>
  );
}
