# 07 — Design System

Visual reference: open `design/preview.html` (RTL Arabic). Match its spacing, density, colors and component
shapes. Direction: **calm, premium, data-dense but airy** — a modern academic SaaS, not a template.
Logo-blue sidebar and headers carrying the official ZOOMIX wordmark (white + gold), royal blue primary, a single gold accent, deep navy for overlays/hero cards; white cards on a cool off-white canvas.

## 1. Brand tokens (CSS variables in `src/styles/tokens.css`, mapped into Tailwind theme)
Brand colors are overridable from Settings → Branding (write `--primary-*` at runtime).

```css
:root {
  /* Primary — Zoomix Royal Blue */
  --primary-50:#EEF3FD; --primary-100:#DCE6FA; --primary-200:#B9CCF4; --primary-300:#8EABEB;
  --primary-400:#5F86DE; --primary-500:#3B6AD2; --primary-600:#255FD3; --primary-700:#264FB0;
  --primary-800:#1F4190; --primary-900:#1A3471;
  /* Accent — Zoomix Gold (use sparingly: active nav, highlights on dark, key CTAs on dark) */
  --accent-400:#F6D365; --accent-500:#EDC042; --accent-600:#C9971A;
  /* Brand — exact logo blue for app chrome (sidebar, auth panel, public headers); the logo artwork sits on it (D66) */
  --brand:#255FD3; --brand-dark:#1C4CB0; --brand-deep:#163E94;
  /* Ink & neutrals */
  --ink-950:#081231; --ink-900:#0D1B45; --ink-800:#16295F;          /* sidebar, headings */
  --bg:#F6F7FB; --surface:#FFFFFF; --surface-2:#FAFAFD;
  --border:#E7E8F0; --border-strong:#D5D7E3;
  --text:#14172B; --text-muted:#6B6F85; --text-subtle:#9A9DB0;
  /* Semantic */
  --success:#12A150; --success-bg:#E7F7EE;
  --warning:#D98E04; --warning-bg:#FFF5DE;
  --danger:#E5484D;  --danger-bg:#FDECEC;
  --info:#2F80ED;    --info-bg:#E8F1FD;
  /* Delivery modes */
  --mode-inperson:#255FD3; --mode-online:#0E9F9E; --mode-hybrid:#D98E04;
  /* Shape */
  --radius-sm:8px; --radius:12px; --radius-lg:16px; --radius-pill:999px;
  --shadow-sm:0 1px 2px rgba(16,24,40,.05);
  --shadow:0 1px 3px rgba(16,24,40,.06),0 4px 12px rgba(16,24,40,.04);
  --shadow-lg:0 12px 32px rgba(16,24,40,.10);
}
.dark { --bg:#081231; --surface:#121A36; --surface-2:#0F1730; --border:#232C4D; --text:#ECEEF7;
        --text-muted:#A3A8C3; }
```
Dark mode: supported via `class="dark"`, toggle in user menu (default light).

## 2. Typography
- Font: **IBM Plex Sans Arabic** (covers Arabic + Latin) via `next/font/google`, weights 400/500/600/700.
  English locale may use **Inter** for Latin with Plex Arabic fallback.
- Numerals: Latin digits by default (`0-9`) with `font-variant-numeric: tabular-nums` in tables/KPIs;
  setting to switch to Arabic-Indic digits.
- Scale (px / line-height): Display 32/40 700 • H1 24/32 700 • H2 20/28 600 • H3 16/24 600 •
  Body 14/22 400 • Small 13/20 • Caption 12/16 500 (muted). KPI number 28/34 700 tabular.
- Arabic text never uses letter-spacing or italic.

## 3. Layout
- App shell: sidebar 264px (collapsed 76px) on `--brand` with the ZOOMIX logo at the top, nav items 40px tall, radius 10, active item =
  `--brand-deep` bg + gold 3px bar on the **start** edge + gold icon. Topbar 64px white with bottom border.
- Content max width 1440px, padding 24px (16px mobile). Grid 12 cols, gap 16/24.
- Mobile (<768): sidebar → drawer; Student & Instructor get a bottom tab bar (64px, safe-area aware).
- Density: tables row 48px (compact 40px toggle).

## 4. Components (build on shadcn/ui + Radix, restyled with tokens; all RTL-aware)
| Component | Spec |
|---|---|
| Button | h-40 (sm 32, lg 48), radius 10, weights 600. Variants: primary (primary-600 → hover 700), secondary (white, border), ghost, danger, accent (gold on ink, for dark surfaces only). Icon start-side. |
| Input / Select / DatePicker | h-40, radius 10, border `--border-strong`, focus ring 3px primary-200. Label above, helper/error below. Phone input with +20 default. Date picker supports Arabic month names. |
| Card | surface, radius 16, border 1px `--border`, shadow-sm, padding 20. Header: title H3 + action link at end. |
| Stat card (KPI) | icon chip 40px (tinted bg), label caption muted, value KPI style, delta pill (▲ success / ▼ danger) + "vs last month". |
| Table | sticky header `--surface-2`, caption-size uppercase-free headers muted 600; zebra none; row hover `--surface-2`; numeric cols end-aligned tabular. Row actions in kebab menu. Mobile → stacked cards. |
| Status chip | pill 24px, 12/500, tinted bg + solid dot. Map: Draft gray · Pending/Submitted warning · Approved/Paid/Held success · Rejected/Returned/Overdue danger · Scheduled info · Cancelled gray strikethrough · Makeup primary. |
| Mode chip | In-person (blue, building icon) · Online (teal, video icon) · Hybrid (amber, split icon). |
| Tabs | underline style, active primary-600 2px. |
| Drawer / Sheet | end-side (left in RTL) 480px for previews and quick edits. |
| Modal | 560px, radius 16, for confirmations; destructive confirms require typing reason when audited. |
| Stepper (wizard) | horizontal numbered steps, done = success check, current = primary. |
| Calendar | week view with time grid, events colored by mode, conflict = red striped outline; day/week/month. |
| Attendance marker | per student row: avatar + name + 4 segmented buttons (حاضر/غائب/متأخر/بعذر) 44px touch targets; sticky "حفظ" bar. |
| Empty state | line illustration (simple SVG), title, one sentence, primary action. |
| Toast | bottom-start, 4s, success/danger/info. |
| Avatar | initials on tinted bg derived from name hash. |
| Progress ring / bar | primary track primary-100. |
| Charts | Recharts; palette: primary-600, mode-online, accent-600, warning, danger; gridlines `--border`; tooltips cards. Follow the dataviz rule: one message per chart, labeled axes, no 3D. |

Icons: **lucide-react**, 20px (18 in dense tables), stroke 1.75. Mirror directional icons in RTL
(chevrons, arrows) via `rtl:-scale-x-100`.

## 5. RTL & i18n rules
- `<html dir="rtl" lang="ar">` for Arabic, `ltr`/`en` for English; switch without reload of data.
- Only logical utilities: `ms/me/ps/pe/start/end/text-start/text-end/border-s/border-e/rounded-s/rounded-e`.
- Numbers, phone, codes, emails inside Arabic text wrapped in `<bdi>` / `dir="ltr"` spans.
- Dates: `Intl.DateTimeFormat(locale, {timeZone: academy tz})`; weekday names localized; week starts **Saturday** (setting).
- Money: `Intl.NumberFormat(locale, {style:'currency', currency:'EGP'})` → "١٬٥٠٠ ج.م" / "EGP 1,500" (digits per setting).
- All copy in `messages/ar.json` & `messages/en.json`; no hard-coded strings (lint rule).

## 6. Motion & feedback
150–200ms ease-out for hovers/drawers; skeletons for loading > 300ms; optimistic updates for attendance &
mark-as-viewed; respect `prefers-reduced-motion`.

## 7. Accessibility
WCAG 2.1 AA contrast (gold only on ink/primary backgrounds, never as text on white), focus-visible rings everywhere,
keyboard navigable tables and wizards, aria-labels on icon buttons, 44px touch targets on mobile.

## 8. Print / PDF templates
- **Receipt (A5)**: logo + branch header, receipt no. & date, student name/code, program/group, amount
  (digits + Arabic words), method, reference, remaining balance, cashier, footer text from settings, "VOID"
  watermark if voided.
- **Certificate (A4 landscape)**: elegant border in primary-700 with thin gold line, academy logo, bilingual
  title "شهادة إتمام / Certificate of Completion", student name (AR & EN), program & level, dates, grade
  (optional setting), signatures (Manager, Head of Instructors), number + QR to verify URL.
- Generate PDFs server-side (`@react-pdf/renderer` with Plex Arabic font registered; verify Arabic shaping —
  if shaping fails use Playwright/Chromium HTML-to-PDF instead).
