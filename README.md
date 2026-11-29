# ZOOMIX Academy LMS — ملف المواصفات لـ Claude Code

الفولدر ده فيه كل اللي Claude Code محتاجه علشان يبني السيستم من الصفر بناءً على بروبوزال ZOOMIX.

## المحتويات
| الملف | فيه إيه |
|---|---|
| `CLAUDE.md` | التعليمات الأساسية لكلود كود (بيقراها تلقائيًا): القواعد الإلزامية وترتيب القراءة |
| `PROMPT.md` | البرومبت اللي هتلصقه في Claude Code |
| `docs/01-product-overview.md` | السيناريو الكامل (قصة مريم وكريم وأحمد…)، الأهداف، النطاق، قاموس المصطلحات AR/EN |
| `docs/02-roles-permissions.md` | الـ 6 رولز، نطاق كل رول، مصفوفة الصلاحيات كاملة، فصل المهام |
| `docs/03-user-journeys.md` | رحلة كل رول خطوة بخطوة + متى تتبعت الإشعارات |
| `docs/04-data-model.md` | كل الجداول والحقول والعلاقات وحالات كل كيان |
| `docs/05-modules-spec.md` | الـ 18 موديول: القواعد + معايير القبول |
| `docs/06-screens-sitemap.md` | كل شاشة لكل رول ومحتواها |
| `docs/07-design-system.md` | الهوية البصرية: الألوان، الخطوط، المكونات، قواعد RTL، قوالب الإيصال والشهادة |
| `docs/08-tech-architecture.md` | التقنيات، هيكل الفولدرات، الأمان، سجل التدقيق |
| `docs/09-kpis-reports.md` | معادلات مؤشرات أداء المدربين وكل التقارير |
| `docs/10-implementation-plan.md` | مراحل التنفيذ بالترتيب وشروط إنهاء كل مرحلة |
| `docs/11-seed-data.md` | بيانات تجريبية واقعية وحسابات دخول لكل رول |
| `design/preview.html` | معاينة بصرية للتصميم (افتحها في المتصفح) |

## طريقة الاستخدام
1. فك الضغط وحط الفولدر في المكان اللي عايز المشروع يتبني فيه.
2. افتح Claude Code جوه الفولدر ده.
3. الصق محتوى `PROMPT.md`.

---

## Developer quick start (EN)
```bash
pnpm install
pnpm db:up                 # Postgres 16 (+ app role), S3 (SeaweedFS), Mailpit
cp .env.example .env       # then set FIELD_ENC_KEYS / HMAC_KEY / SESSION_SECRET (see comments)
pnpm db:migrate            # apply migrations (owner role)
pnpm db:seed               # ZOOMIX tenant + demo2 tenant + platform operator
pnpm dev                   # open http://zoomix.localhost:3000/ar/login
```
- Demo password for all accounts: `Zoomix@2026`.
- Admin/Manager need TOTP: `pnpm demo:otp admin@zoomix.academy` prints the current code.
- Second academy (isolation demo): `http://demo2.localhost:3000` (`admin@demo2.test`, …).
- Platform console host: `http://console.localhost:3000` (`platform@quantumsoft.dev`) — screens land in Phase 1.

Quality gates: `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm security && pnpm ops:restore-test`
