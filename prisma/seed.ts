/**
 * Seed (docs/11) — idempotent per academy: re-running skips academies that already exist.
 * Runs as the app role (RLS on) inside each academy's tenant context, exactly like the app.
 *
 * Phase 0/1 scope: academies, platform admin, settings, branches, rooms, travel, staff & instructors, students,
 * programs/levels/session plans/grade schemes/rubrics/briefs/prerequisites. Later phases extend this file.
 */
import fs from 'node:fs';
import { rootPrisma, tenantTx } from '../src/server/db/prisma';
import { hashPassword } from '../src/server/auth/password';
import { encryptField } from '../src/server/security/crypto';
import { generateTotpSecret } from '../src/server/security/totp';
import { generateSessions } from '../src/server/schedule/generate';
import type { Tx } from '../src/server/db/prisma';

if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

// Production demo: pass SEED_DEMO_PASSWORD (never the public dev default) and SEED_TOTP_FILE outside the repo.
const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Zoomix@2026';
// Remote databases (e.g. Neon from another continent) need a long interactive-transaction timeout.
const TX_TIMEOUT = Number(process.env.SEED_TX_TIMEOUT_MS ?? 180_000);
const GRADE_SCHEME = [
  { key: 'assignments', nameAr: 'التكليفات', nameEn: 'Assignments', type: 'ASSIGNMENTS', weight: 30 },
  { key: 'exams', nameAr: 'الاختبارات', nameEn: 'Exams', type: 'EXAMS', weight: 20 },
  {
    key: 'finalProject',
    nameAr: 'المشروع النهائي',
    nameEn: 'Final project',
    type: 'FINAL_PROJECT',
    weight: 40,
  },
  { key: 'attendance', nameAr: 'الحضور', nameEn: 'Attendance', type: 'ATTENDANCE', weight: 10 },
];

const PROGRAMS = [
  {
    code: 'GD',
    slug: 'graphic-design',
    nameAr: 'التصميم الجرافيكي',
    nameEn: 'Graphic Design',
    category: 'design',
    levels: 3,
    price: [450000, 500000, 550000],
    plans: [
      'مبادئ التصميم',
      'نظرية الألوان',
      'الطباعة والخطوط',
      'Photoshop أساسيات',
      'Illustrator أساسيات',
      'تصميم الشعار',
      'الهوية البصرية',
      'تصميم المطبوعات',
      'السوشيال ميديا',
      'التكوين والشبكات',
      'ملف الأعمال',
      'عرض المشروع',
    ],
    plansEn: [
      'Design principles',
      'Color theory',
      'Typography',
      'Photoshop basics',
      'Illustrator basics',
      'Logo design',
      'Visual identity',
      'Print design',
      'Social media design',
      'Composition & grids',
      'Portfolio',
      'Project presentation',
    ],
  },
  {
    code: 'UX',
    slug: 'ui-ux-design',
    nameAr: 'تصميم واجهات وتجربة المستخدم',
    nameEn: 'UI/UX Design',
    category: 'design',
    levels: 2,
    price: [550000, 600000],
  },
  {
    code: 'FE',
    slug: 'front-end-development',
    nameAr: 'تطوير الواجهات الأمامية',
    nameEn: 'Front-End Development',
    category: 'tech',
    levels: 3,
    price: [500000, 550000, 600000],
  },
  {
    code: 'DM',
    slug: 'digital-marketing',
    nameAr: 'التسويق الرقمي',
    nameEn: 'Digital Marketing',
    category: 'business',
    levels: 2,
    price: [400000, 450000],
  },
  {
    code: 'EN',
    slug: 'english-for-business',
    nameAr: 'الإنجليزية للأعمال',
    nameEn: 'English for Business',
    category: 'language',
    levels: 4,
    price: [350000, 350000, 400000, 400000],
  },
];

const FIRST_AR = [
  'محمد',
  'أحمد',
  'محمود',
  'مصطفى',
  'يوسف',
  'عمر',
  'علي',
  'حسن',
  'خالد',
  'كريم',
  'مريم',
  'فاطمة',
  'نور',
  'سارة',
  'هبة',
  'ياسمين',
  'منة',
  'آية',
  'سلمى',
  'رنا',
  'إسلام',
  'زياد',
  'مازن',
  'آدم',
  'ملك',
  'جنى',
  'حبيبة',
  'شهد',
  'لينا',
  'تسنيم',
];
const FIRST_EN = [
  'Mohamed',
  'Ahmed',
  'Mahmoud',
  'Mostafa',
  'Youssef',
  'Omar',
  'Ali',
  'Hassan',
  'Khaled',
  'Karim',
  'Mariam',
  'Fatma',
  'Nour',
  'Sara',
  'Heba',
  'Yasmin',
  'Menna',
  'Aya',
  'Salma',
  'Rana',
  'Eslam',
  'Ziad',
  'Mazen',
  'Adam',
  'Malak',
  'Jana',
  'Habiba',
  'Shahd',
  'Lina',
  'Tasneem',
];
const LAST_AR = [
  'حسن',
  'إبراهيم',
  'عبد الله',
  'السيد',
  'محمود',
  'جمال',
  'فؤاد',
  'سمير',
  'عادل',
  'رمضان',
  'شريف',
  'منصور',
  'الشافعي',
  'عثمان',
  'نصر',
];
const LAST_EN = [
  'Hassan',
  'Ibrahim',
  'Abdallah',
  'El-Sayed',
  'Mahmoud',
  'Gamal',
  'Fouad',
  'Samir',
  'Adel',
  'Ramadan',
  'Sherif',
  'Mansour',
  'El-Shafei',
  'Osman',
  'Nasr',
];

/** Demo TOTP secrets are written here so `pnpm demo:otp` can print codes (DECISIONS D29). Git-ignored. */
const DEMO_SECRETS_FILE = process.env.SEED_TOTP_FILE || '.demo-totp.json';

async function seedPlatform(pwHash: string, secrets: Record<string, string>) {
  const email = 'platform@quantumsoft.dev';
  const existing = await rootPrisma.platformUser.findUnique({ where: { email } });
  if (existing) return;
  const secret = generateTotpSecret();
  secrets[`platform:${email}`] = secret;
  await rootPrisma.platformUser.create({
    data: {
      email,
      passwordHash: pwHash,
      nameAr: 'مشغل المنصة',
      nameEn: 'Platform Operator',
      isDemo: true,
      totpSecretEnc: encryptField(secret),
      totpEnabledAt: new Date(),
    },
  });
}

async function seedAcademy(
  opts: { slug: string; nameAr: string; nameEn: string; studentCount: number; full: boolean },
  pwHash: string,
  secrets: Record<string, string>,
) {
  const existing = await rootPrisma.academy.findUnique({ where: { slug: opts.slug } });
  if (existing) {
    // Non-destructive upgrades: add data sets introduced by later phases if missing.
    const domain = opts.slug === 'zoomix' ? 'zoomix.academy' : `${opts.slug}.test`;
    const added = await tenantTx(
      existing.id,
      async (tx) => {
        if (opts.full && (await tx.group.count()) === 0) {
          await seedGroups(tx, existing.id, domain);
          return ['groups'];
        }
        return [];
      },
      { timeout: TX_TIMEOUT },
    );
    console.log(
      `• academy ${opts.slug} exists — ${added.length ? `added: ${added.join(', ')}` : 'up to date'}`,
    );
    return;
  }
  const academy = await rootPrisma.academy.create({
    data: {
      slug: opts.slug,
      nameAr: opts.nameAr,
      nameEn: opts.nameEn,
      status: 'ACTIVE',
      plan: 'pro',
      maxStudents: 5000,
      maxBranches: 10,
    },
  });
  const A = academy.id;
  const year = new Date().getUTCFullYear();

  try {
    await tenantTx(
      A,
      async (tx) => {
        // Settings
        await tx.setting.createMany({
          data: [
            { key: 'academy.nameAr', value: opts.nameAr },
            { key: 'academy.nameEn', value: opts.nameEn },
            { key: 'holidays', value: [`${year}-12-25`, `${year + 1}-01-07`, `${year + 1}-01-25`] },
          ],
        });

        // Branches, travel, rooms
        const NC = await tx.branch.create({
          data: {
            code: 'NC',
            nameAr: 'مدينة نصر',
            nameEn: 'Nasr City',
            address: '12 Abbas El-Akkad St, Nasr City, Cairo',
            phone: '0222700000',
          },
        });
        const HE = await tx.branch.create({
          data: {
            code: 'HE',
            nameAr: 'مصر الجديدة',
            nameEn: 'Heliopolis',
            address: '45 El-Merghany St, Heliopolis, Cairo',
            phone: '0224150000',
          },
        });
        const ON = await tx.branch.create({
          data: { code: 'ON', nameAr: 'أونلاين', nameEn: 'Online Campus', isOnline: true },
        });
        await tx.branchTravel.createMany({
          data: [
            { fromBranchId: NC.id, toBranchId: HE.id, minutes: 40 },
            { fromBranchId: HE.id, toBranchId: NC.id, minutes: 40 },
          ],
        });
        const rooms: [string, string, string, number, 'CLASSROOM' | 'LAB' | 'STUDIO'][] = [
          [NC.id, 'قاعة ١', 'Room 1', 20, 'CLASSROOM'],
          [NC.id, 'قاعة ٢', 'Room 2', 16, 'CLASSROOM'],
          [NC.id, 'معمل A', 'Lab A', 12, 'LAB'],
          [NC.id, 'الاستوديو', 'Studio', 10, 'STUDIO'],
          [HE.id, 'قاعة ١', 'Room 1', 18, 'CLASSROOM'],
          [HE.id, 'قاعة ٢', 'Room 2', 14, 'CLASSROOM'],
          [HE.id, 'معمل B', 'Lab B', 12, 'LAB'],
        ];
        for (const [branchId, name, nameEn, capacity, type] of rooms) {
          await tx.room.create({
            data: {
              branchId,
              name,
              nameEn,
              capacity,
              type,
              equipment: type === 'LAB' ? ['pc', 'projector'] : ['projector', 'whiteboard'],
            },
          });
        }

        // Staff (docs/11 accounts)
        const domain = opts.slug === 'zoomix' ? 'zoomix.academy' : `${opts.slug}.test`;
        const staff = async (
          role: 'ADMIN' | 'MANAGER' | 'HEAD_INSTRUCTOR' | 'RECEPTIONIST',
          email: string,
          nameAr: string,
          nameEn: string,
          title: string,
          extra: { branchId?: string; supervisesAll?: boolean } = {},
        ) => {
          const needsTotp = role === 'ADMIN' || role === 'MANAGER';
          const secret = needsTotp ? generateTotpSecret() : null;
          if (secret) secrets[`${opts.slug}:${email}`] = secret;
          const u = await tx.user.create({
            data: {
              email,
              role,
              passwordHash: pwHash,
              isDemo: true,
              mustChangePassword: false,
              branchId: extra.branchId,
              supervisesAll: extra.supervisesAll ?? false,
              emailVerifiedAt: new Date(),
              totpSecretEnc: secret ? encryptField(secret) : null,
              totpEnabledAt: secret ? new Date() : null,
              staffProfile: { create: { nameAr, nameEn, title } },
            },
          });
          return u;
        };
        await staff('ADMIN', `admin@${domain}`, 'زياد مصطفى', 'Ziad Mostafa', 'System Admin');
        await staff('MANAGER', `manager@${domain}`, 'حسام عادل', 'Hossam Adel', 'General Manager');
        const head = await staff(
          'HEAD_INSTRUCTOR',
          `head@${domain}`,
          'د. نهى سمير',
          'Dr. Noha Samir',
          'Head of Instructors',
          { supervisesAll: true },
        );
        await staff('RECEPTIONIST', `reception.nc@${domain}`, 'أحمد جمال', 'Ahmed Gamal', 'Front desk', {
          branchId: NC.id,
        });
        await staff('RECEPTIONIST', `reception.he@${domain}`, 'منة الله طارق', 'Menna Tarek', 'Front desk', {
          branchId: HE.id,
        });

        // Instructors
        const instr = async (
          email: string,
          nameAr: string,
          nameEn: string,
          specialties: string[],
          branchIds: string[],
        ) =>
          tx.user.create({
            data: {
              email,
              role: 'INSTRUCTOR',
              passwordHash: pwHash,
              isDemo: true,
              mustChangePassword: false,
              emailVerifiedAt: new Date(),
              instructorProfile: {
                create: {
                  nameAr,
                  nameEn,
                  specialties,
                  supervisorId: head.id,
                  branches: { create: branchIds.map((branchId) => ({ branchId })) },
                },
              },
            },
          });
        await instr(`karim@${domain}`, 'م. كريم فؤاد', 'Eng. Karim Fouad', ['GD', 'FE'], [NC.id, HE.id]);
        await instr(`sara@${domain}`, 'سارة حلمي', 'Sara Helmy', ['DM', 'GD'], [NC.id]);
        await instr(`omar@${domain}`, 'عمر خالد', 'Omar Khaled', ['UX', 'EN'], [HE.id, ON.id]);

        // Programs → levels → session plans; grade schemes; rubric + brief; prerequisites
        const rubric = await tx.rubric.create({
          data: {
            name: 'Final project rubric',
            criteria: {
              create: [
                {
                  nameAr: 'الفكرة والإبداع',
                  nameEn: 'Concept & creativity',
                  maxScore: 25,
                  weight: 25,
                  order: 1,
                },
                { nameAr: 'الجودة التقنية', nameEn: 'Technical quality', maxScore: 35, weight: 35, order: 2 },
                {
                  nameAr: 'اكتمال المتطلبات',
                  nameEn: 'Requirements coverage',
                  maxScore: 25,
                  weight: 25,
                  order: 3,
                },
                { nameAr: 'العرض والتقديم', nameEn: 'Presentation', maxScore: 15, weight: 15, order: 4 },
              ],
            },
          },
        });
        for (const p of PROGRAMS) {
          const prog = await tx.program.create({
            data: {
              code: p.code,
              slug: p.slug,
              nameAr: p.nameAr,
              nameEn: p.nameEn,
              category: p.category,
              descriptionAr: `برنامج ${p.nameAr} من الصفر حتى الاحتراف بمشاريع عملية.`,
              descriptionEn: `${p.nameEn} from zero to professional, with hands-on projects.`,
            },
          });
          let prev: string | null = null;
          for (let i = 1; i <= p.levels; i++) {
            const level = await tx.level.create({
              data: {
                programId: prog.id,
                order: i,
                nameAr: `المستوى ${i}`,
                nameEn: `Level ${i}`,
                durationWeeks: 6,
                sessionsCount: 12,
                defaultCapacity: 18,
                price: p.price[i - 1],
                gradeScheme: GRADE_SCHEME,
              },
            });
            await tx.sessionPlan.createMany({
              data: Array.from({ length: 12 }, (_, k) => ({
                levelId: level.id,
                order: k + 1,
                titleAr: p.plans?.[k] ? `${p.plans[k]}` : `المحاضرة ${k + 1}`,
                titleEn: p.plansEn?.[k] ? `${p.plansEn[k]}` : `Session ${k + 1}`,
                durationMinutes: 120,
              })),
            });
            await tx.finalProjectBrief.create({
              data: {
                levelId: level.id,
                titleAr: `مشروع ${p.nameAr} — المستوى ${i}`,
                titleEn: `${p.nameEn} — Level ${i} project`,
                description: 'Build a complete project applying the level outcomes.',
                rubricId: rubric.id,
              },
            });
            if (prev)
              await tx.levelPrerequisite.create({
                data: { levelId: level.id, requiredLevelId: prev, allowPlacementTestBypass: true },
              });
            prev = level.id;
          }
        }

        // Students (Mariam first — docs/01 story)
        await tx.studentCodeSequence.create({ data: { year, last: 0 } });
        const branches = [NC, HE, ON];
        for (let i = 0; i < opts.studentCount; i++) {
          const isMariam = i === 0;
          const fi = (i * 7) % FIRST_AR.length;
          const li = (i * 11 + 3) % LAST_AR.length;
          const seq = i + 1;
          await tx.user.create({
            data: {
              role: 'STUDENT',
              isDemo: true,
              mustChangePassword: false,
              passwordHash: pwHash,
              email: isMariam ? `mariam@student.${domain}` : `student${seq}@student.${domain}`,
              phone: isMariam
                ? '01012345678'
                : `01${['0', '1', '2', '5'][i % 4]}${String(20000000 + i * 7919).padStart(8, '0')}`,
              studentProfile: {
                create: {
                  studentCode: `ZMX-S-${year}-${String(seq).padStart(5, '0')}`,
                  nameAr: isMariam ? 'مريم حسن' : `${FIRST_AR[fi]} ${LAST_AR[li]}`,
                  nameEn: isMariam ? 'Mariam Hassan' : `${FIRST_EN[fi]} ${LAST_EN[li]}`,
                  gender: (fi >= 10 && fi <= 19) || fi >= 24 ? 'F' : 'M',
                  source: ['walk-in', 'facebook', 'referral', 'instagram', 'website'][i % 5],
                  homeBranchId: isMariam ? NC.id : branches[i % 3].id,
                  birthDate: new Date(Date.UTC(1995 + (i % 12), i % 12, 1 + (i % 27))),
                },
              },
            },
          });
        }
        await tx.studentCodeSequence.update({
          where: { academyId_year: { academyId: A, year } },
          data: { last: opts.studentCount },
        });
        if (opts.full) await seedGroups(tx, A, domain);
      },
      { timeout: TX_TIMEOUT },
    );
  } catch (e) {
    await rootPrisma.academy.delete({ where: { id: A } }).catch(() => {}); // tx rolled back → remove the empty academy row
    throw e;
  }
  console.log(`✓ academy ${opts.slug} (${opts.nameEn}) seeded`);
}

/** Local date (Cairo) of the most recent `weekday` on/before today minus `weeksAgo` weeks. */
function dateOn(weekday: number, weeksAgo: number) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekday + 7) % 7) - weeksAgo * 7);
  return d.toISOString().slice(0, 10);
}

interface GroupSpec {
  code: string;
  program: string;
  level: number;
  branch: 'NC' | 'HE' | 'ON';
  mode: 'IN_PERSON' | 'ONLINE' | 'HYBRID';
  room?: string;
  capacity: number;
  instructor: 'karim' | 'sara' | 'omar';
  pattern: { weekday: number; startTime: string; endTime: string }[];
  weeksAgo: number;
  status: 'PLANNED' | 'OPEN' | 'RUNNING' | 'COMPLETED';
  enrolled: number;
  waiting?: number;
  mariam?: boolean;
}

const GROUPS: GroupSpec[] = [
  {
    code: 'G-GD1-NC-07',
    program: 'GD',
    level: 1,
    branch: 'NC',
    mode: 'IN_PERSON',
    room: 'Room 2',
    capacity: 16,
    instructor: 'karim',
    pattern: [
      { weekday: 0, startTime: '18:00', endTime: '20:00' },
      { weekday: 2, startTime: '18:00', endTime: '20:00' },
    ],
    weeksAgo: 3,
    status: 'RUNNING',
    enrolled: 13,
    mariam: true,
  },
  {
    code: 'G-FE2-HE-02',
    program: 'FE',
    level: 2,
    branch: 'HE',
    mode: 'HYBRID',
    room: 'Lab B',
    capacity: 18,
    instructor: 'karim',
    pattern: [
      { weekday: 1, startTime: '18:00', endTime: '20:00' },
      { weekday: 3, startTime: '18:00', endTime: '20:00' },
    ],
    weeksAgo: 4,
    status: 'RUNNING',
    enrolled: 7,
  },
  {
    code: 'G-DM1-NC-04',
    program: 'DM',
    level: 1,
    branch: 'NC',
    mode: 'IN_PERSON',
    room: 'Room 1',
    capacity: 16,
    instructor: 'sara',
    pattern: [
      { weekday: 1, startTime: '18:00', endTime: '20:00' },
      { weekday: 4, startTime: '18:00', endTime: '20:00' },
    ],
    weeksAgo: 2,
    status: 'RUNNING',
    enrolled: 16,
    waiting: 3,
  },
  {
    code: 'G-GD2-NC-02',
    program: 'GD',
    level: 2,
    branch: 'NC',
    mode: 'IN_PERSON',
    room: 'Lab A',
    capacity: 12,
    instructor: 'sara',
    pattern: [
      { weekday: 6, startTime: '14:00', endTime: '16:00' },
      { weekday: 2, startTime: '14:00', endTime: '16:00' },
    ],
    weeksAgo: 5,
    status: 'RUNNING',
    enrolled: 10,
  },
  {
    code: 'G-UX1-ON-03',
    program: 'UX',
    level: 1,
    branch: 'ON',
    mode: 'ONLINE',
    capacity: 25,
    instructor: 'omar',
    pattern: [
      { weekday: 6, startTime: '20:00', endTime: '22:00' },
      { weekday: 3, startTime: '20:00', endTime: '22:00' },
    ],
    weeksAgo: 3,
    status: 'RUNNING',
    enrolled: 24,
  },
  {
    code: 'G-EN1-HE-01',
    program: 'EN',
    level: 1,
    branch: 'HE',
    mode: 'IN_PERSON',
    room: 'Room 1',
    capacity: 18,
    instructor: 'omar',
    pattern: [
      { weekday: 6, startTime: '10:00', endTime: '12:00' },
      { weekday: 1, startTime: '10:00', endTime: '12:00' },
    ],
    weeksAgo: 4,
    status: 'RUNNING',
    enrolled: 12,
  },
  {
    code: 'G-EN2-HE-02',
    program: 'EN',
    level: 2,
    branch: 'HE',
    mode: 'HYBRID',
    room: 'Room 2',
    capacity: 14,
    instructor: 'omar',
    pattern: [
      { weekday: 0, startTime: '10:00', endTime: '12:00' },
      { weekday: 2, startTime: '10:00', endTime: '12:00' },
    ],
    weeksAgo: 1,
    status: 'RUNNING',
    enrolled: 9,
  },
  {
    code: 'G-GD1-NC-05',
    program: 'GD',
    level: 1,
    branch: 'NC',
    mode: 'IN_PERSON',
    room: 'Room 2',
    capacity: 16,
    instructor: 'karim',
    pattern: [
      { weekday: 0, startTime: '18:00', endTime: '20:00' },
      { weekday: 2, startTime: '18:00', endTime: '20:00' },
    ],
    weeksAgo: 16,
    status: 'COMPLETED',
    enrolled: 12,
  },
  {
    code: 'G-DM1-HE-01',
    program: 'DM',
    level: 1,
    branch: 'HE',
    mode: 'IN_PERSON',
    room: 'Room 1',
    capacity: 18,
    instructor: 'sara',
    pattern: [
      { weekday: 4, startTime: '16:00', endTime: '18:00' },
      { weekday: 1, startTime: '14:00', endTime: '16:00' },
    ],
    weeksAgo: 18,
    status: 'COMPLETED',
    enrolled: 10,
  },
  {
    code: 'G-GD1-HE-08',
    program: 'GD',
    level: 1,
    branch: 'HE',
    mode: 'HYBRID',
    room: 'Room 2',
    capacity: 14,
    instructor: 'karim',
    pattern: [
      { weekday: 6, startTime: '12:30', endTime: '14:30' },
      { weekday: 4, startTime: '12:30', endTime: '14:30' },
    ],
    weeksAgo: -2,
    status: 'OPEN',
    enrolled: 4,
  },
  {
    code: 'G-FE1-NC-03',
    program: 'FE',
    level: 1,
    branch: 'NC',
    mode: 'IN_PERSON',
    room: 'Lab A',
    capacity: 12,
    instructor: 'sara',
    pattern: [
      { weekday: 0, startTime: '10:00', endTime: '12:00' },
      { weekday: 3, startTime: '10:00', endTime: '12:00' },
    ],
    weeksAgo: -1,
    status: 'OPEN',
    enrolled: 3,
  },
  {
    code: 'G-UX2-ON-01',
    program: 'UX',
    level: 2,
    branch: 'ON',
    mode: 'ONLINE',
    capacity: 25,
    instructor: 'omar',
    pattern: [{ weekday: 4, startTime: '20:00', endTime: '22:00' }],
    weeksAgo: -3,
    status: 'OPEN',
    enrolled: 0,
  },
];

async function seedGroups(tx: Tx, A: string, domain: string) {
  const branches = Object.fromEntries((await tx.branch.findMany({})).map((b) => [b.code, b]));
  const rooms = await tx.room.findMany({});
  const instructors = Object.fromEntries(
    await Promise.all(
      ['karim', 'sara', 'omar'].map(
        async (n) =>
          [n, (await tx.user.findFirstOrThrow({ where: { email: `${n}@${domain}` } })).id] as const,
      ),
    ),
  );
  const manager = await tx.user.findFirstOrThrow({ where: { role: 'MANAGER' } });
  const students = await tx.studentProfile.findMany({ orderBy: { studentCode: 'asc' } });
  const mariam = students[0];
  const pool: Record<string, typeof students> = { NC: [], HE: [], ON: [] };
  for (const s of students.slice(1))
    pool[Object.keys(branches).find((k) => branches[k].id === s.homeBranchId) ?? 'NC'].push(s);
  const take = (branch: string, n: number) => {
    const out: typeof students = [];
    const order = branch === 'ON' ? ['ON', 'NC', 'HE'] : [branch, 'ON', branch === 'NC' ? 'HE' : 'NC'];
    for (const b of order) while (out.length < n && pool[b].length) out.push(pool[b].shift()!);
    return out;
  };
  const now = Date.now();
  for (const g of GROUPS) {
    const level = await tx.level.findFirstOrThrow({
      where: { order: g.level, program: { code: g.program } },
      include: { sessionPlans: { orderBy: { order: 'asc' } } },
    });
    const branch = branches[g.branch];
    const room = g.room ? rooms.find((r) => r.branchId === branch.id && r.nameEn === g.room) : undefined;
    const startDate = dateOn(g.pattern[0].weekday, g.weeksAgo);
    const gen = generateSessions({
      startDate,
      pattern: g.pattern,
      count: level.sessionsCount,
      holidays: [],
      tz: 'Africa/Cairo',
    });
    const meetingUrl = g.mode === 'IN_PERSON' ? null : `https://meet.example.com/${g.code.toLowerCase()}`;
    const group = await tx.group.create({
      data: {
        code: g.code,
        levelId: level.id,
        branchId: branch.id,
        deliveryMode: g.mode,
        capacity: g.capacity,
        instructorId: instructors[g.instructor],
        defaultRoomId: room?.id ?? null,
        defaultMeetingUrl: meetingUrl,
        startDate: new Date(`${startDate}T00:00:00Z`),
        endDate: new Date(`${gen[gen.length - 1].date}T00:00:00Z`),
        schedulePattern: g.pattern,
        status: g.status,
        gradeSchemeSnapshot: level.gradeScheme as object,
      },
    });
    for (const [i, s] of gen.entries()) {
      const past = s.endAt.getTime() < now;
      const sess = await tx.session.create({
        data: {
          groupId: group.id,
          sessionPlanId: level.sessionPlans[i]?.id ?? null,
          index: s.index,
          date: new Date(`${s.date}T00:00:00Z`),
          startAt: s.startAt,
          endAt: s.endAt,
          roomId: g.mode === 'ONLINE' ? null : (room?.id ?? null),
          meetingUrl,
          instructorId: instructors[g.instructor],
          status: past ? 'HELD' : 'SCHEDULED',
          actualStartAt: past ? new Date(s.startAt.getTime() + ((i * 7) % 12) * 60_000) : null,
        },
      });
      if (sess.roomId)
        await tx.roomBooking.create({
          data: {
            roomId: sess.roomId,
            startAt: s.startAt,
            endAt: s.endAt,
            purpose: 'SESSION',
            sessionId: sess.id,
            bookedById: manager.id,
          },
        });
    }
    const enrolled = [...(g.mariam ? [mariam] : []), ...take(g.branch, g.enrolled - (g.mariam ? 1 : 0))];
    for (const [i, st] of enrolled.entries()) {
      await tx.enrollment.create({
        data: {
          studentId: st.id,
          groupId: group.id,
          enrolledAt: new Date(new Date(`${startDate}T00:00:00Z`).getTime() - 7 * 86400_000),
          attendanceMode:
            g.mode === 'ONLINE' || (g.mode === 'HYBRID' && i % 3 === 0) ? 'ONLINE' : 'IN_PERSON',
          status: g.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE',
        },
      });
    }
    for (let w = 0; w < (g.waiting ?? 0); w++) {
      const st = take(g.branch, 1)[0];
      if (st)
        await tx.waitingListEntry.create({
          data: {
            levelId: level.id,
            branchId: branch.id,
            groupId: group.id,
            studentId: st.id,
            position: w + 1,
          },
        });
    }
  }
}

async function main() {
  const pwHash = await hashPassword(PASSWORD);
  const secrets: Record<string, string> = fs.existsSync(DEMO_SECRETS_FILE)
    ? JSON.parse(fs.readFileSync(DEMO_SECRETS_FILE, 'utf8'))
    : {};
  try {
    await seedPlatform(pwHash, secrets);
    await seedAcademy(
      { slug: 'zoomix', nameAr: 'أكاديمية زوميكس', nameEn: 'ZOOMIX Academy', studentCount: 120, full: true },
      pwHash,
      secrets,
    );
    await seedAcademy(
      {
        slug: 'demo2',
        nameAr: 'أكاديمية النخبة',
        nameEn: 'Elite Academy (demo #2)',
        studentCount: 15,
        full: false,
      },
      pwHash,
      secrets,
    );
  } finally {
    // always persist generated TOTP secrets (a failed run must not orphan enrolled accounts)
    fs.writeFileSync(DEMO_SECRETS_FILE, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  }
  console.log(
    process.env.SEED_DEMO_PASSWORD
      ? 'Demo accounts seeded with the provided SEED_DEMO_PASSWORD.'
      : `Demo password for all accounts: ${PASSWORD}. TOTP codes: pnpm demo:otp <email>`,
  );
}

main()
  .then(() => rootPrisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await rootPrisma.$disconnect();
    process.exit(1);
  });
