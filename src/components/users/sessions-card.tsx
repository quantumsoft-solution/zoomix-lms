'use client';
import * as React from 'react';
import { useTranslations, useFormatter } from 'next-intl';
import { Monitor, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { useToast } from '@/components/ui/toast';
import { logoutOtherDevicesAction } from '@/app/[locale]/app/security-actions';

type S = { id: string; createdAt: Date; lastSeenAt: Date; ip: string | null; userAgent: string | null; current: boolean };

function device(ua: string | null) {
  if (!ua) return null;
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [br, os].filter(Boolean).join(' · ') || null;
}

export function SessionsCard({ sessions, now }: { sessions: S[]; now: Date }) {
  const t = useTranslations('profile');
  const f = useFormatter();
  const toast = useToast();
  const [list, setList] = React.useState(sessions);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col">
        {list.map((s) => {
          const Icon = /Mobile|Android|iPhone/.test(s.userAgent ?? '') ? Smartphone : Monitor;
          return (
            <li key={s.id} className="flex items-center gap-3 py-2.5 border-b border-border last:border-0">
              <Icon className="size-5 text-muted" />
              <div className="flex-1 min-w-0">
                <b className="block font-semibold truncate">{device(s.userAgent) ?? t('unknownDevice')}</b>
                <span className="text-caption text-muted">
                  {t('lastSeen')}: {f.relativeTime(new Date(s.lastSeenAt), now)} {s.ip ? <bdi dir="ltr">· {s.ip}</bdi> : null}
                </span>
              </div>
              {s.current ? <Chip tone="success">{t('thisDevice')}</Chip> : null}
            </li>
          );
        })}
      </ul>
      {list.length > 1 ? (
        <div>
          <Button
            variant="secondary"
            onClick={async () => {
              const r = await logoutOtherDevicesAction();
              if (r.ok) {
                setList((l) => l.filter((x) => x.current));
                toast('success', t('loggedOutOthers'));
              }
            }}
          >
            {t('logoutOthers')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
