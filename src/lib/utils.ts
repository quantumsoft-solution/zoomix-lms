import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our type scale (text-body, text-small, …) are font sizes, not colors — without this twMerge drops
// `text-white` when it sees `text-body` later (white-on-primary buttons rendered with ink text).
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['display', 'h1', 'h2', 'h3', 'body', 'small', 'caption', 'kpi'] }] } },
});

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
