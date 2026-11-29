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
        const added: string[] = [];
        if (opts.full && (await tx.group.count()) === 0) {
          await seedGroups(tx, existing.id, domain);
          added.push('groups');
        }
        if (opts.full && (await tx.feePlan.count()) === 0 && (await tx.group.count()) > 0) {
          await seedOperations(tx, existing.id);
          added.push('fees+payments+attendance+requests');
        }
        if (opts.full && (await tx.assignment.count()) === 0 && (await tx.group.count()) > 0) {
          await seedAcademic(tx, domain);
          added.push('content+assessments+grades+final-projects+messages');
        }
        if (opts.full && (await tx.kpiDefinitionVersion.count()) === 0 && (await tx.group.count()) > 0) {
          await seedCompletion(tx, existing.id, domain);
          added.push('surveys+kpis+certificates+announcements+stats');
        }
        return added;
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
        if (opts.full) {
      await seedGroups(tx, A, domain);
      await seedOperations(tx, A);
      await seedAcademic(tx, domain);
      await seedCompletion(tx, A, domain);
    }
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

/** Phase 2 demo data (docs/11): fee plans, payments (gapless receipts), overdue, attendance, requests. */
async function seedOperations(tx: Tx, _academyId: string) {
  const now = Date.now();
  const year = new Date().getUTCFullYear();
  const rec = Object.fromEntries((await tx.user.findMany({ where: { role: 'RECEPTIONIST' }, select: { id: true, branchId: true } })).map((u) => [u.branchId!, u.id]));
  const manager = await tx.user.findFirstOrThrow({ where: { role: 'MANAGER' } });
  const branches = await tx.branch.findMany({});
  const fallbackBranch = branches.find((b) => b.code === 'NC')!;
  const seq = new Map<string, number>();
  const nextReceipt = (b: { id: string; code: string }) => {
    const n = (seq.get(b.id) ?? 0) + 1;
    seq.set(b.id, n);
    return `RCP-${b.code}-${year}-${String(n).padStart(6, '0')}`;
  };
  const enrollments = await tx.enrollment.findMany({ include: { group: { include: { level: true } }, student: true }, orderBy: { enrolledAt: 'asc' } });
  let overdueMade = 0;
  let voided = false;
  for (const [i, e] of enrollments.entries()) {
    const isMariam = e.student.nameEn === 'Mariam Hassan';
    const price = e.group.level.price;
    const discount = isMariam || i % 5 === 0 ? 10 : i % 11 === 0 ? 20 : 0;
    const net = price - Math.round((price * discount) / 100);
    const pending = discount > 15;
    const billable = pending ? price : net;
    const installments = isMariam || i % 3 !== 0 ? 3 : 1;
    const start = e.group.startDate;
    const base = Math.floor(billable / installments / 100) * 100;
    const plan = await tx.feePlan.create({
      data: {
        enrollmentId: e.id, listPrice: price, discountType: discount ? 'PERCENT' : 'NONE', discountValue: discount,
        discountReason: discount === 10 ? 'Early bird' : discount === 20 ? 'Sibling discount' : null,
        discountStatus: discount === 0 ? 'NONE' : pending ? 'PENDING' : 'APPROVED', netAmount: billable,
        planType: installments === 1 ? 'FULL' : 'INSTALLMENTS', installmentsCount: installments, createdById: rec[e.student.homeBranchId] ?? manager.id,
      },
    });
    const branch = branches.find((b) => b.id === e.student.homeBranchId && !b.isOnline) ?? fallbackBranch;
    for (let k = 0; k < installments; k++) {
      const due = isMariam && k === 1 ? new Date(now + 5 * 86400_000) : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + k, Math.min(start.getUTCDate(), 28)));
      const amount = k === 0 ? billable - base * (installments - 1) : base;
      const completed = e.group.status === 'COMPLETED';
      // paid: completed → all; first installment always; others paid if due & not chosen as overdue
      const makeOverdue = !completed && k > 0 && due.getTime() < now && overdueMade < 15 && i % 2 === 0;
      const paid = completed || k === 0 || (due.getTime() < now && !makeOverdue);
      const status = paid ? 'PAID' : due.getTime() < now ? 'OVERDUE' : 'PENDING';
      if (makeOverdue) overdueMade++;
      const inst = await tx.installment.create({ data: { feePlanId: plan.id, number: k + 1, dueDate: due, amount, paidAmount: paid ? amount : 0, status } });
      if (paid) {
        const number = nextReceipt(branch);
        const paidAt = new Date(Math.min(now - 3600_000, Math.max(due.getTime() - 2 * 86400_000, e.enrolledAt.getTime())));
        const pay = await tx.payment.create({
          data: { feePlanId: plan.id, installmentId: inst.id, amount, method: (['CASH', 'CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS'] as const)[i % 5], reference: i % 5 >= 2 ? `TRX-${100000 + i * 7 + k}` : null, paidAt, recordedById: rec[branch.id] ?? manager.id, branchId: branch.id, allocations: { create: [{ installmentId: inst.id, amount }] }, receipt: { create: { number } } },
        });
        if (!voided && i === 7 && k === 0) {
          // one voided receipt (docs/11) — re-recorded right after
          voided = true;
          await tx.payment.update({ where: { id: pay.id }, data: { voidedAt: new Date(paidAt.getTime() + 600_000), voidReason: 'Wrong amount typed', voidedById: rec[branch.id] ?? manager.id } });
          await tx.payment.create({ data: { feePlanId: plan.id, installmentId: inst.id, amount, method: 'CASH', paidAt: new Date(paidAt.getTime() + 900_000), recordedById: rec[branch.id] ?? manager.id, branchId: branch.id, allocations: { create: [{ installmentId: inst.id, amount }] }, receipt: { create: { number: nextReceipt(branch) } } } });
        }
      }
    }
  }
  for (const [branchId, last] of seq) await tx.receiptSequence.create({ data: { branchId, year, last } });

  // Attendance for HELD sessions: ~85% present; 4 students near the limit, 1 over; Mariam: 2 absences.
  const held = await tx.session.findMany({ where: { status: 'HELD' }, include: { group: { include: { enrollments: { include: { student: true } } } } }, orderBy: { startAt: 'asc' } });
  const absences = new Map<string, number>();
  const nearLimit = new Set<string>();
  const overLimit = new Set<string>();
  const running = enrollments.filter((e) => e.group.status === 'RUNNING' && e.student.nameEn !== 'Mariam Hassan');
  running.slice(3, 7).forEach((e) => nearLimit.add(e.id));
  if (running[8]) overLimit.add(running[8].id);
  for (const s of held) {
    for (const [k, e] of s.group.enrollments.entries()) {
      const isMariam = e.student.nameEn === 'Mariam Hassan';
      const a = absences.get(e.id) ?? 0;
      let status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' = 'PRESENT';
      const r = (s.index * 31 + k * 17) % 100;
      if (isMariam) status = (s.index === 2 || s.index === 4) ? 'ABSENT' : 'PRESENT';
      else if (overLimit.has(e.id) && a < 4) status = 'ABSENT';
      else if (nearLimit.has(e.id) && a < 2) status = 'ABSENT';
      else if (r < 7 && a < 1 && !nearLimit.has(e.id)) status = 'ABSENT';
      else if (r < 12) status = 'LATE';
      else if (r < 14) status = 'EXCUSED';
      if (status === 'ABSENT') absences.set(e.id, a + 1);
      await tx.attendance.create({ data: { sessionId: s.id, enrollmentId: e.id, status, mode: e.attendanceMode, recordedById: s.instructorId ?? manager.id, recordedAt: new Date(s.startAt.getTime() + 10 * 60_000) } });
    }
  }
  for (const [eid, n] of absences) {
    const e = enrollments.find((x) => x.id === eid)!;
    const limit = Math.floor((e.group.level.sessionsCount * 25) / 100);
    if (n > limit) await tx.enrollment.update({ where: { id: eid }, data: { absenceExceeded: true } });
    else if (n >= Math.max(1, Math.floor(limit * 0.75))) await tx.enrollment.update({ where: { id: eid }, data: { absenceWarnedAt: new Date() } });
  }

  // Registration requests in every status
  const programs = await tx.program.findMany({ include: { levels: { take: 1 } } });
  const names = ['سلمى فاروق', 'كريم وائل', 'هدى عصام', 'آدم حسين', 'ريم ممدوح', 'مالك سيد', 'جودي أشرف', 'ياسين طارق'];
  const statuses = ['NEW', 'NEW', 'NEW', 'CONTACTED', 'PLACEMENT_SCHEDULED', 'ACCEPTED', 'REJECTED', 'CANCELLED'] as const;
  for (const [k, name] of names.entries()) {
    const p = programs[k % programs.length];
    await tx.registrationRequest.create({
      data: {
        source: k % 3 === 0 ? 'PHONE' : 'PUBLIC_FORM', name, phone: `0109${String(1000000 + k * 7331).slice(0, 7)}`, programId: p.id, levelId: p.levels[0]?.id,
        preferredBranchId: branches[k % 2].id, preferredMode: (['IN_PERSON', 'ONLINE', 'HYBRID'] as const)[k % 3], preferredTime: k % 2 ? 'مساءً' : 'صباحًا', status: statuses[k],
        notes: statuses[k] === 'NEW' ? [] : [{ at: new Date(now - 86400_000).toISOString(), by: 'seed', text: 'تم الاتصال وتحديد موعد زيارة' }],
      },
    });
  }
}

/**
 * Phase 3 demo data (docs/11): content in every state, assignments & exams with submissions (draft / submitted
 * for approval / approved), final projects (submitted / evaluated / approved), message threads.
 * Mariam (G-GD1-NC-07): one approved assignment grade, one pending assignment.
 */
async function seedAcademic(tx: Tx, domain: string) {
  const now = Date.now();
  const day = 86400_000;
  const head = await tx.user.findFirstOrThrow({ where: { email: `head@${domain}` } });
  const groups = await tx.group.findMany({
    where: { status: { in: ['RUNNING', 'COMPLETED'] }, instructorId: { not: null } },
    include: { level: { include: { briefs: true } }, sessions: { orderBy: { index: 'asc' } }, enrollments: { include: { student: true }, orderBy: { enrolledAt: 'asc' } } },
    orderBy: { code: 'asc' },
  });
  const pct = (seed: number) => 55 + ((seed * 37) % 45); // 55..99
  for (const [gi, g] of groups.entries()) {
    const ins = g.instructorId!;
    const isStory = g.code === 'G-GD1-NC-07';
    const held = g.sessions.filter((s) => s.status === 'HELD');
    const upcoming = g.sessions.find((s) => s.status === 'SCHEDULED');
    const ago = (d: number) => new Date(now - d * day);

    // ── content: approved per held session (+ recording), one pending, one rejected, one draft, one ON_SESSION
    const approvedItems: string[] = [];
    for (const s of held.slice(0, 6)) {
      const types = s.index % 2 ? (['SLIDES', 'RECORDING'] as const) : (['LINK', 'VIDEO'] as const);
      for (const [k, type] of types.entries()) {
        const c = await tx.contentItem.create({
          data: {
            groupId: g.id, levelId: g.levelId, sessionPlanId: s.sessionPlanId, type,
            title: type === 'RECORDING' ? `تسجيل الجلسة ${s.index}` : type === 'SLIDES' ? `شرائح الجلسة ${s.index}` : type === 'VIDEO' ? `فيديو تطبيقي ${s.index}` : `مرجع الجلسة ${s.index}`,
            url: `https://learn.example.com/${g.code.toLowerCase()}/s${s.index}/${k}`, status: 'APPROVED', releaseMode: 'ON_APPROVAL',
            releaseAt: new Date(s.startAt.getTime() - day), uploadedById: ins, reviewedById: head.id, reviewedAt: new Date(s.startAt.getTime() - day), submittedAt: new Date(s.startAt.getTime() - 2 * day),
          },
        });
        approvedItems.push(c.id);
      }
    }
    if (g.status === 'RUNNING') {
      const next = upcoming?.sessionPlanId ?? null;
      await tx.contentItem.create({ data: { groupId: g.id, levelId: g.levelId, sessionPlanId: next, type: 'SLIDES', title: 'شرائح الجلسة القادمة', url: `https://learn.example.com/${g.code.toLowerCase()}/next`, status: 'PENDING', releaseMode: 'ON_SESSION', uploadedById: ins, submittedAt: ago(1) } });
      if (gi % 2 === 0) await tx.contentItem.create({ data: { groupId: g.id, levelId: g.levelId, sessionPlanId: next, type: 'LINK', title: 'تمرين إضافي', url: `https://learn.example.com/${g.code.toLowerCase()}/extra`, status: 'REJECTED', rejectedOnce: true, reviewComment: 'يرجى إضافة وصف للتمرين وخطوات الحل', reviewedById: head.id, reviewedAt: ago(1), releaseMode: 'ON_APPROVAL', uploadedById: ins, submittedAt: ago(2) } });
      await tx.contentItem.create({ data: { groupId: g.id, levelId: g.levelId, sessionPlanId: next, type: 'VIDEO', title: 'مسودة: فيديو شرح', url: `https://learn.example.com/${g.code.toLowerCase()}/draft`, status: 'DRAFT', releaseMode: 'ON_APPROVAL', uploadedById: ins } });
      if (upcoming) await tx.contentItem.create({ data: { groupId: g.id, levelId: g.levelId, sessionPlanId: upcoming.sessionPlanId, type: 'LINK', title: 'ملف العمل للجلسة القادمة', url: `https://learn.example.com/${g.code.toLowerCase()}/work`, status: 'APPROVED', releaseMode: 'ON_SESSION', releaseAt: upcoming.startAt, uploadedById: ins, reviewedById: head.id, reviewedAt: ago(1), submittedAt: ago(2) } });
    }
    const active = g.enrollments.filter((e) => e.status === 'ACTIVE' || e.status === 'COMPLETED');
    // content views (progress): ~70%; Mariam viewed most
    for (const [k, e] of active.entries()) {
      const share = e.student.nameEn === 'Mariam Hassan' ? 0.8 : ((k * 13) % 10) / 10;
      for (const id of approvedItems.slice(0, Math.round(approvedItems.length * share))) await tx.contentView.create({ data: { contentItemId: id, studentId: e.studentId } });
    }

    // ── assignment A1 (past due, graded & APPROVED), A2 (due soon, partial submissions, ungraded)
    const a1 = await tx.assignment.create({ data: { groupId: g.id, title: 'تكليف 1: تحليل هوية بصرية', instructions: 'اختر علامة تجارية معروفة وحلّل عناصر هويتها البصرية (الشعار، الألوان، الخطوط) في ملف PDF من 3 صفحات.', dueAt: ago(10), maxScore: 10, allowLate: true, latePenaltyPercent: 10, status: 'PUBLISHED', createdById: ins, createdAt: ago(20) } });
    const a1Batch = await tx.gradeBatch.create({ data: { groupId: g.id, componentKey: 'assignments', sourceType: 'ASSIGNMENT', sourceId: a1.id, title: a1.title, submittedById: ins, submittedAt: ago(7), status: 'APPROVED', decidedById: head.id, decidedAt: ago(6) } });
    for (const [k, e] of active.entries()) {
      if (k % 9 === 8) continue; // a few never submitted
      const score = Math.round(pct(k + gi) / 10);
      const late = k % 7 === 3;
      await tx.submission.create({ data: { assignmentId: a1.id, studentId: e.studentId, text: 'مرفق التحليل — تم التركيز على اتساق الألوان والخطوط.', link: `https://drive.example.com/a1/${k}`, submittedAt: late ? ago(9) : ago(11), isLate: late, score, feedback: score >= 8 ? 'عمل ممتاز وتحليل واضح' : 'جيد، يحتاج مزيدًا من الأمثلة', gradedById: ins, gradedAt: ago(8) } });
      await tx.gradeEntry.create({ data: { groupId: g.id, studentId: e.studentId, componentKey: 'assignments', sourceType: 'ASSIGNMENT', sourceId: a1.id, scorePercent: score * 10 * (late ? 0.9 : 1), status: 'APPROVED', batchId: a1Batch.id, enteredById: ins, approvedById: head.id, approvedAt: ago(6) } });
    }
    if (g.status === 'RUNNING') {
      const a2 = await tx.assignment.create({ data: { groupId: g.id, title: 'تكليف 2: تصميم بوستر', instructions: 'صمّم بوستر لفعالية ثقافية بمقاس A3 باستخدام شبكة تصميم واضحة. سلّم ملف PNG ورابط الملف المصدري.', dueAt: new Date(now + 3 * day), maxScore: 20, allowLate: false, status: 'PUBLISHED', createdById: ins, createdAt: ago(3) } });
      for (const [k, e] of active.entries()) {
        if (e.student.nameEn === 'Mariam Hassan' || k % 3 !== 0) continue; // Mariam: pending assignment
        await tx.submission.create({ data: { assignmentId: a2.id, studentId: e.studentId, link: `https://drive.example.com/a2/${k}`, text: 'البوستر في الرابط المرفق', submittedAt: ago(1) } });
      }
      await tx.assignment.create({ data: { groupId: g.id, title: 'تكليف 3: مسودة', instructions: 'سيُنشر لاحقًا.', dueAt: new Date(now + 14 * day), maxScore: 10, createdById: ins } });

      // ── exam E1 (closed, auto-graded): story group → batch SUBMITTED (head inbox); others → DRAFT entries
      const e1 = await tx.exam.create({ data: { groupId: g.id, title: 'اختبار قصير 1', instructions: 'اختبار من 3 أسئلة — 15 دقيقة.', opensAt: ago(6), closesAt: ago(5), durationMinutes: 15, attempts: 1, shuffle: true, maxScore: 10, status: 'PUBLISHED', createdById: ins } });
      const q1 = await tx.question.create({ data: { examId: e1.id, type: 'MCQ_SINGLE', text: 'أي نظام ألوان يُستخدم للطباعة؟', options: [{ id: 'a', text: 'RGB' }, { id: 'b', text: 'CMYK' }, { id: 'c', text: 'HSL' }], correct: 'b', points: 4, order: 1 } });
      const q2 = await tx.question.create({ data: { examId: e1.id, type: 'TRUE_FALSE', text: 'الصور النقطية (Raster) يمكن تكبيرها بلا فقد في الجودة.', correct: false, points: 3, order: 2 } });
      const q3 = await tx.question.create({ data: { examId: e1.id, type: 'SHORT', text: 'ما اسم البرنامج الأشهر لتحرير الصور من Adobe؟', correct: ['فوتوشوب', 'Photoshop'], points: 3, order: 3 } });
      const e1Batch = isStory ? await tx.gradeBatch.create({ data: { groupId: g.id, componentKey: 'exams', sourceType: 'EXAM', sourceId: e1.id, title: e1.title, submittedById: ins, submittedAt: ago(1), status: 'SUBMITTED' } }) : null;
      for (const [k, e] of active.entries()) {
        if (k % 8 === 7) continue;
        const right = [k % 4 !== 1, k % 3 !== 2, k % 5 !== 4];
        const total = (right[0] ? 4 : 0) + (right[1] ? 3 : 0) + (right[2] ? 3 : 0);
        const at = await tx.examAttempt.create({ data: { examId: e1.id, studentId: e.studentId, startedAt: ago(5.9), expiresAt: new Date(now - 5.9 * day + 15 * 60_000), submittedAt: new Date(now - 5.9 * day + 12 * 60_000), questionOrder: [q2.id, q1.id, q3.id], autoScore: total, totalScore: total, status: 'GRADED' } });
        await tx.answer.createMany({ data: [
          { attemptId: at.id, questionId: q1.id, value: right[0] ? 'b' : 'a', awardedPoints: right[0] ? 4 : 0 },
          { attemptId: at.id, questionId: q2.id, value: right[1] ? false : true, awardedPoints: right[1] ? 3 : 0 },
          { attemptId: at.id, questionId: q3.id, value: right[2] ? 'فوتوشوب' : 'إليستريتور', awardedPoints: right[2] ? 3 : 0 },
        ] });
        await tx.gradeEntry.create({ data: { groupId: g.id, studentId: e.studentId, componentKey: 'exams', sourceType: 'EXAM', sourceId: e1.id, scorePercent: total * 10, status: e1Batch ? 'SUBMITTED' : 'DRAFT', batchId: e1Batch?.id ?? null, enteredById: ins } });
      }
      // an exam open now for students to try (Mariam can take it)
      const e2 = await tx.exam.create({ data: { groupId: g.id, title: 'اختبار قصير 2', opensAt: ago(1), closesAt: new Date(now + 5 * day), durationMinutes: 20, attempts: 2, shuffle: true, maxScore: 10, status: 'PUBLISHED', createdById: ins } });
      await tx.question.createMany({ data: [
        { examId: e2.id, type: 'MCQ_MULTI', text: 'أي مما يلي يُعد من مبادئ التصميم؟', options: [{ id: 'a', text: 'التباين' }, { id: 'b', text: 'المحاذاة' }, { id: 'c', text: 'الضغط' }, { id: 'd', text: 'التكرار' }], correct: ['a', 'b', 'd'], points: 4, order: 1 },
        { examId: e2.id, type: 'TRUE_FALSE', text: 'الشعار الجيد يجب أن يعمل بلون واحد.', correct: true, points: 2, order: 2 },
        { examId: e2.id, type: 'ESSAY', text: 'اشرح بإيجاز الفرق بين الهوية البصرية والشعار.', points: 4, order: 3 },
      ] });
    }

    // ── final projects (completed groups): approved / evaluated / submitted / returned
    const brief = g.level.briefs[0];
    if (brief && g.status === 'COMPLETED') {
      const criteria = await tx.rubricCriterion.findMany({ where: { rubricId: brief.rubricId }, orderBy: { order: 'asc' } });
      for (const [k, e] of active.entries()) {
        const kind = k < active.length - 3 ? 'APPROVED' : (['EVALUATED', 'SUBMITTED', 'RETURNED'] as const)[k - (active.length - 3)];
        const scores = Object.fromEntries(criteria.map((c, j) => [c.id, Math.max(1, Math.round((c.maxScore * pct(k + j + gi)) / 100))]));
        const wsum = criteria.reduce((s, c) => s + c.weight, 0) || 1;
        const total = Math.round((criteria.reduce((s, c) => s + (scores[c.id] / c.maxScore) * c.weight, 0) / wsum) * 10000) / 100;
        const sub = await tx.finalProjectSubmission.create({ data: { groupId: g.id, briefId: brief.id, studentId: e.studentId, link: `https://behance.example.com/project/${g.code.toLowerCase()}-${k}`, notes: 'المشروع كامل مع ملف العرض.', submittedAt: ago(12), version: kind === 'RETURNED' ? 1 : 1 + (k % 2), status: kind } });
        if (kind === 'SUBMITTED') continue;
        await tx.finalProjectEvaluation.create({ data: { submissionId: sub.id, evaluatorId: ins, scores, totalPercent: total, passed: total >= 60, comments: 'تنفيذ متقن وفكرة واضحة.', submittedAt: ago(9), ...(kind === 'APPROVED' ? { headReviewerId: head.id, headDecision: 'APPROVED' as const, decidedAt: ago(7) } : kind === 'RETURNED' ? { headReviewerId: head.id, headDecision: 'RETURNED' as const, headComment: 'يرجى إضافة صفحة توضح مراحل التطوير', decidedAt: ago(7) } : {}) } });
        if (kind === 'APPROVED') await tx.gradeEntry.create({ data: { groupId: g.id, studentId: e.studentId, componentKey: 'finalProject', sourceType: 'FINAL_PROJECT', sourceId: 'final', scorePercent: total, status: 'APPROVED', enteredById: ins, approvedById: head.id, approvedAt: ago(7) } });
      }
    }

    // ── messages: Mariam ↔ Karim direct, group thread for the story group
    if (isStory) {
      const mariam = active.find((e) => e.student.nameEn === 'Mariam Hassan');
      if (mariam) {
        const t = await tx.messageThread.create({ data: { type: 'DIRECT', participants: { create: [{ userId: mariam.student.userId, lastReadAt: ago(0.5) }, { userId: ins, lastReadAt: ago(1) }] } } });
        await tx.message.createMany({ data: [
          { threadId: t.id, senderId: mariam.student.userId, body: 'مساء الخير يا بشمهندس، هل يمكن تسليم التكليف الثاني بصيغة PDF؟', sentAt: ago(1.2) },
          { threadId: t.id, senderId: ins, body: 'أهلًا مريم، نعم PDF مقبول مع رابط الملف المصدري.', sentAt: ago(1.1) },
          { threadId: t.id, senderId: mariam.student.userId, body: 'تمام، شكرًا جزيلًا!', sentAt: ago(0.6) },
        ] });
      }
      const gt = await tx.messageThread.create({ data: { type: 'GROUP', groupId: g.id, participants: { create: [{ userId: ins }, ...active.map((e) => ({ userId: e.student.userId }))] } } });
      await tx.message.create({ data: { threadId: gt.id, senderId: ins, body: 'تذكير: موعد تسليم التكليف الثاني بعد 3 أيام. بالتوفيق للجميع!', sentAt: ago(0.8) } });
    }
  }
}

/**
 * Phase 4 demo data (docs/11): survey rounds + responses, KPI definition v1 with a PUBLISHED previous-quarter
 * cycle and the current OPEN cycle, certificates in every state (issued / handed over / nominated / eligible),
 * announcements, and materialized dashboard stats.
 */
async function seedCompletion(tx: Tx, A: string, domain: string) {
  const now = Date.now();
  const day = 86400_000;
  const head = await tx.user.findFirstOrThrow({ where: { email: `head@${domain}` } });
  const manager = await tx.user.findFirstOrThrow({ where: { role: 'MANAGER' } });
  const karim = await tx.user.findFirstOrThrow({ where: { email: `karim@${domain}` } });

  // surveys: one round per running/completed group; ~70% respond (Mariam's open round stays unanswered)
  const tpl = await tx.surveyTemplate.create({
    data: {
      title: 'تقييم المدرب — منتصف المستوى',
      questions: [
        { id: 'q1', type: 'RATING', textAr: 'وضوح الشرح', textEn: 'Clarity of explanation' },
        { id: 'q2', type: 'RATING', textAr: 'الالتزام بالمواعيد', textEn: 'Punctuality' },
        { id: 'q3', type: 'RATING', textAr: 'التفاعل مع الطلاب', textEn: 'Engagement with students' },
        { id: 'q4', type: 'RATING', textAr: 'فائدة المحتوى', textEn: 'Usefulness of the content' },
        { id: 'c', type: 'COMMENT', textAr: 'ملاحظات إضافية', textEn: 'Additional comments' },
      ],
    },
  });
  const groups = await tx.group.findMany({ where: { status: { in: ['RUNNING', 'COMPLETED'] } }, include: { enrollments: { include: { student: true } } }, orderBy: { code: 'asc' } });
  const comments = ['شرح ممتاز وأمثلة عملية', 'أتمنى وقتًا أطول للتطبيق', 'المدرب متعاون جدًا', 'المحتوى مفيد ومنظم'];
  for (const [gi, g] of groups.entries()) {
    const open = g.status === 'RUNNING' && g.code === 'G-GD1-NC-07';
    const r = await tx.surveyRound.create({ data: { templateId: tpl.id, groupId: g.id, opensAt: new Date(now - (open ? 2 : 40) * day), closesAt: new Date(now + (open ? 5 : -33) * day) } });
    for (const [k, e] of g.enrollments.entries()) {
      if (e.student.nameEn === 'Mariam Hassan' || (k + gi) % 10 >= 7) continue;
      const base = 3 + ((k + gi) % 3); // 3..5
      await tx.surveyResponse.create({ data: { roundId: r.id, studentId: e.studentId, submittedAt: new Date(r.opensAt.getTime() + day), answers: { q1: base, q2: Math.min(5, base + (k % 2)), q3: Math.max(2, base - (k % 2)), q4: base, ...(k % 3 === 0 ? { c: comments[k % comments.length] } : {}) } } });
    }
  }

  // KPI definition v1 (default weights) + previous quarter (PUBLISHED) + current quarter (OPEN)
  const { DEFAULT_WEIGHTS } = await import('../src/server/services/kpi-calc');
  const { runCalculationTx } = await import('../src/server/services/kpis');
  const def = await tx.kpiDefinitionVersion.create({ data: { version: 1, createdById: head.id, cycleType: 'QUARTERLY', indicators: Object.entries(DEFAULT_WEIGHTS).map(([key, weight]) => ({ key, weight })), activeFrom: new Date(now - 200 * day) } });
  // demo cycles: the previous one covers the seeded history up to two weeks ago, the current one runs from there
  const split = new Date(now - 14 * day);
  const prev = await tx.kpiCycle.create({ data: { definitionVersionId: def.id, name: 'الدورة السابقة', startDate: new Date(now - 150 * day), endDate: new Date(split.getTime() - 1) } });
  const cur = await tx.kpiCycle.create({ data: { definitionVersionId: def.id, name: 'الدورة الحالية', startDate: split, endDate: new Date(now + 76 * day) } });
  await runCalculationTx(tx, A, prev.id);
  for (const [i, r] of (await tx.kpiResult.findMany({ where: { cycleId: prev.id } })).entries()) {
    const parts = { preparation: 18 + (i % 7), delivery: 17 + (i % 8), engagement: 16 + (i % 9), management: 19 + (i % 6) };
    const scores = { ...(r.indicatorScores as Record<string, unknown>), headReview: { raw: parts.preparation + parts.delivery + parts.engagement + parts.management, normalized: parts.preparation + parts.delivery + parts.engagement + parts.management, weight: DEFAULT_WEIGHTS.headReview, sources: [], parts } };
    await tx.kpiResult.update({ where: { id: r.id }, data: { indicatorScores: scores } });
  }
  await runCalculationTx(tx, A, prev.id); // re-total with the reviews
  await tx.kpiCycle.update({ where: { id: prev.id }, data: { status: 'PUBLISHED', publishedAt: new Date(now - day) } });
  await tx.kpiResult.updateMany({ where: { cycleId: prev.id }, data: { publishedAt: new Date(now - day) } });
  await runCalculationTx(tx, A, cur.id);
  await tx.kpiCycle.update({ where: { id: cur.id }, data: { status: 'OPEN' } });

  // certificates from real eligibility: ~half issued (2 handed over), 4 nominated, the rest eligible
  const { refreshEligibilityTx } = await import('../src/server/services/certificates');
  await refreshEligibilityTx(tx, A);
  const eligible = await tx.certificate.findMany({ where: { status: 'ELIGIBLE' }, include: { enrollment: { include: { student: true } } }, orderBy: { createdAt: 'asc' } });
  const year = new Date(now).getUTCFullYear();
  const issueN = Math.min(10, Math.max(0, eligible.length - 6));
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seq = 0;
  for (const [i, c] of eligible.entries()) {
    if (i < issueN) {
      seq++;
      const code = Array.from({ length: 10 }, (_, k) => alphabet[(i * 7 + k * 13 + seq * 3) % alphabet.length]).join('');
      await tx.certificate.update({ where: { id: c.id }, data: { status: i < 2 ? 'HANDED_OVER' : 'ISSUED', nominatedById: head.id, nominatedAt: new Date(now - 6 * day), approvedById: manager.id, approvedAt: new Date(now - 5 * day), issuedAt: new Date(now - 5 * day), number: `CERT-${year}-${String(seq).padStart(6, '0')}`, verificationCode: `${code}`, ...(i < 2 ? { handedOverAt: new Date(now - 2 * day), handedOverToName: c.enrollment.student.nameAr } : {}) } });
    } else if (i < issueN + 4) {
      await tx.certificate.update({ where: { id: c.id }, data: { status: 'NOMINATED', nominatedById: head.id, nominatedAt: new Date(now - day) } });
    }
  }
  if (seq) await tx.certificateSequence.create({ data: { year, last: seq } });

  // announcements
  const nc = await tx.branch.findFirst({ where: { code: 'NC' } });
  const g07 = await tx.group.findFirst({ where: { code: 'G-GD1-NC-07' } });
  await tx.announcement.createMany({ data: [
    { authorId: manager.id, title: 'إجازة رسمية يوم الخميس', body: 'تُغلق جميع الفروع يوم الخميس القادم بمناسبة العطلة الرسمية، وتُعوَّض الجلسات تلقائيًا.', audience: {}, pinned: true, publishAt: new Date(now - day) },
    ...(nc ? [{ authorId: manager.id, title: 'تحديث مواعيد استقبال فرع مدينة نصر', body: 'يعمل الاستقبال من 10 صباحًا حتى 9 مساءً طوال أيام الأسبوع عدا الجمعة.', audience: { roles: ['STUDENT'], branchIds: [nc.id] }, publishAt: new Date(now - 3 * day) }] : []),
    ...(g07 ? [{ authorId: karim.id, title: 'ورشة تطبيقية يوم السبت', body: 'ورشة اختيارية لمراجعة التكليف الثاني يوم السبت 6 مساءً في القاعة 2.', audience: { roles: ['STUDENT'], groupIds: [g07.id] }, publishAt: new Date(now - 0.5 * day) }] : []),
  ] });

  const { computeDailyStatsTx } = await import('../src/server/services/stats');
  await computeDailyStatsTx(tx, A);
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
    // Large-seed runs (docs/13 §6: 3 academies × 5k students) add a third, fully seeded academy.
    if (process.env.SEED_THIRD_ACADEMY === '1')
      await seedAcademy(
        { slug: 'perf3', nameAr: 'أكاديمية الأداء', nameEn: 'Perf Academy #3', studentCount: 15, full: true },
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
