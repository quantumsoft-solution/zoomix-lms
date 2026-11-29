'use client';
import * as React from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

type ToastKind = 'success' | 'danger' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}
const Ctx = React.createContext<(kind: ToastKind, message: string) => void>(() => {});
export const useToast = () => React.useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const push = React.useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, kind, message }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="fixed bottom-20 md:bottom-6 start-4 z-[60] flex flex-col gap-2 max-w-[calc(100vw-32px)]">
        {items.map((t) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'danger' ? XCircle : Info;
          return (
            <div
              key={t.id}
              role="status"
              className={cn(
                'flex items-center gap-2.5 bg-surface border border-border shadow-lg rounded-[12px] px-4 py-3 min-w-64',
              )}
            >
              <Icon
                className={cn(
                  'size-5',
                  t.kind === 'success' && 'text-success',
                  t.kind === 'danger' && 'text-danger',
                  t.kind === 'info' && 'text-info',
                )}
              />
              <span className="font-medium">{t.message}</span>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
