import * as React from 'react';
import { cn } from '@/lib/utils';
import { A } from '@/components/ui/a';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  align?: 'start' | 'end' | 'center';
  /** shown as primary line on the mobile stacked card */
  primary?: boolean;
  hideOnMobile?: boolean;
  className?: string;
}

/**
 * Data table (docs/07 §4): sticky header, row hover, numeric end-aligned; on < md becomes stacked cards.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
  dense,
  onRowHref,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: React.ReactNode;
  dense?: boolean;
  onRowHref?: (row: T) => string | undefined;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  const alignCls = (a?: Column<T>['align']) => (a === 'end' ? 'text-end' : a === 'center' ? 'text-center' : 'text-start');
  return (
    <>
      <div tabIndex={0} className="hidden md:block overflow-x-auto -mx-5 focus-visible:outline-2 focus-visible:outline-primary-500">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-[1]">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={cn(
                    'bg-surface-2 text-muted font-semibold text-caption px-3 py-2.5 border-b border-border first:ps-5 last:pe-5',
                    alignCls(c.align),
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const href = onRowHref?.(r);
              return (
                <tr key={rowKey(r)} className="group hover:bg-surface-2 transition-colors">
                  {columns.map((c, i) => (
                    <td
                      key={c.key}
                      className={cn(
                        'px-3 border-b border-border align-middle first:ps-5 last:pe-5',
                        dense ? 'h-10' : 'h-12 py-3',
                        alignCls(c.align),
                        c.className,
                      )}
                    >
                      {href && i === 0 ? (
                        <A href={href} className="hover:text-primary-600">
                          {c.cell(r)}
                        </A>
                      ) : (
                        c.cell(r)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="md:hidden flex flex-col gap-2.5">
        {rows.map((r) => {
          const primary = columns.filter((c) => c.primary);
          const rest = columns.filter((c) => !c.primary && !c.hideOnMobile);
          const href = onRowHref?.(r);
          const inner = (
            <>
              <div className="flex flex-col gap-1 mb-2">
                {primary.map((c) => (
                  <div key={c.key}>{c.cell(r)}</div>
                ))}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-small">
                {rest.map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-caption text-muted">{c.header}</dt>
                    <dd className="truncate">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            </>
          );
          return (
            <li key={rowKey(r)} className="bg-surface border border-border rounded-[14px] p-3.5">
              {href ? <A href={href}>{inner}</A> : inner}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function Who({ name, sub, avatar }: { name: React.ReactNode; sub?: React.ReactNode; avatar?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {avatar}
      <div className="min-w-0">
        <b className="block font-semibold leading-[18px] truncate">{name}</b>
        {sub ? <span className="text-caption font-normal text-muted truncate block">{sub}</span> : null}
      </div>
    </div>
  );
}
