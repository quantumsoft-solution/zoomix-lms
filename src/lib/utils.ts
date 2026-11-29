import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Stable hash → index (for avatar tints). */
export function hashIndex(s: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % mod;
}

export function initials(name: string): string {
  const parts = name.replace(/^(م\.|د\.|Eng\.|Dr\.)\s*/u, '').trim().split(/\s+/);
  return (parts[0]?.[0] ?? '?').toUpperCase();
}
