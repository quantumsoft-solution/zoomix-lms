/**
 * M1 Users & roles service. OWNS: User, StudentProfile, InstructorProfile, InstructorBranch, StaffProfile.
 * Every read is scoped (scopeWhere 'users' → 'user'); every privilege change is audited, step-up protected
 * (at the action layer) and revokes the target's sessions (docs/12 AC-6).
 */
import { CONSENT_VERSION } from '@/lib/privacy';
import type { Prisma, Role } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { afterCursor, decodeCursor, toPage, type Page } from '../core/pagination';
import { withIdempotency } from '../core/idempotency';
import { nextStudentCode } from '../core/sequences';
import { encryptField, hmac } from '../security/crypto';
import { newToken, sha256 } from '../auth/tokens';
import { hashPassword } from '../auth/password';
import { revokeUserSessions } from './auth';
import { notify } from './notifications';
import { assertStudentCapacity } from '../tenancy/limits';
import type { CreateUserInput } from '@/lib/validators/users';

export const OWNS = ['user', 'studentProfile', 'instructorProfile', 'instructorBranch', 'staffProfile'] as const;

const INVITE_HOURS = 72;

export interface UserRow {
  id: string;
  role: Role;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  branchId: string | null;
  createdAt: Date;
  lastLoginAt: Date | null;
  nameAr: string;
  nameEn: string;
  studentCode: string | null;
  homeBranchId: string | null;
  studentProfileId: string | null;
  totpEnabled: boolean;
}

const userInclude = {
  studentProfile: { select: { id: true, studentCode: true, nameAr: true, nameEn: true, homeBranchId: true } },
  instructorProfile: { select: { nameAr: true, nameEn: true } },
  staffProfile: { select: { nameAr: true, nameEn: true } },
} satisfies Prisma.UserInclude;

type UserWithProfiles = Prisma.UserGetPayload<{ include: typeof userInclude }>;

function toRow(u: UserWithProfiles): UserRow {
  const p = u.studentProfile ?? u.instructorProfile ?? u.staffProfile;
  return {
    id: u.id,
    role: u.role,
    email: u.email,
    phone: u.phone,
    isActive: u.isActive,
    branchId: u.branchId,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    nameAr: p?.nameAr ?? '',
    nameEn: p?.nameEn ?? '',
    studentCode: u.studentProfile?.studentCode ?? null,
    homeBranchId: u.studentProfile?.homeBranchId ?? null,
    studentProfileId: (u.studentProfile as { id?: string } | null)?.id ?? null,
    totpEnabled: Boolean(u.totpEnabledAt),
  };
}

export async function listUsers(
  ctx: UserCtx,
  f: { q?: string; role?: Role; branchId?: string; status?: 'active' | 'inactive'; cursor?: string; take: number },
): Promise<Page<UserRow>> {
  assertCan(ctx.user, 'users', 'view');
  const q = f.q?.trim();
  const where: Prisma.UserWhereInput = {
    AND: [
      scopeWhere(ctx.user, 'users', 'user'),
      { deletedAt: null },
      f.role ? { role: f.role } : {},
      f.branchId ? { OR: [{ branchId: f.branchId }, { studentProfile: { homeBranchId: f.branchId } }] } : {},
      f.status ? { isActive: f.status === 'active' } : {},
      q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q.replace(/\D/g, '') || q } },
              { studentProfile: { OR: [{ nameAr: { contains: q } }, { nameEn: { contains: q, mode: 'insensitive' } }, { studentCode: { contains: q, mode: 'insensitive' } }] } },
              { instructorProfile: { OR: [{ nameAr: { contains: q } }, { nameEn: { contains: q, mode: 'insensitive' } }] } },
              { staffProfile: { OR: [{ nameAr: { contains: q } }, { nameEn: { contains: q, mode: 'insensitive' } }] } },
            ],
          }
        : {},
      afterCursor(decodeCursor(f.cursor)),
    ],
  };
  const rows = await ctx.db.user.findMany({ where, include: userInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: f.take + 1 });
  return toPage(rows.map(toRow), f.take);
}

export async function getUser(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'users', 'view');
  const u = await ctx.db.user.findFirst({
    where: { AND: [scopeWhere(ctx.user, 'users', 'user'), { id, deletedAt: null }] },
    include: {
      ...userInclude,
      branch: { select: { id: true, nameAr: true, nameEn: true } },
      instructorProfile: { select: { nameAr: true, nameEn: true, specialties: true, supervisorId: true, branches: { select: { branchId: true } } } },
      studentProfile: { select: { studentCode: true, nameAr: true, nameEn: true, homeBranchId: true, birthDate: true, gender: true, guardianName: true, guardianPhone: true, source: true } },
    },
  });
  if (!u) throw new NotFoundError();
  return { ...toRow(u as unknown as UserWithProfiles), supervisesAll: u.supervisesAll, branch: u.branch, instructor: u.instructorProfile, student: u.studentProfile };
}

/** Invite link = single-use set-password token (72h), delivered via outbox (email + SMS). */
async function issueInvite(tx: Tx, userId: string) {
  const token = newToken();
  await tx.passwordResetToken.create({ data: { id: sha256(token), userId, expiresAt: new Date(Date.now() + INVITE_HOURS * 3600_000) } });
  return token;
}

export async function createUser(ctx: UserCtx, input: CreateUserInput, opts: { appUrl: string; locale: string; viaRegistration?: boolean }) {
  const actor = ctx.user;
  if (opts.viaRegistration) {
    // D41: the student file is part of registration (Registration: Full for Admin/Manager/Receptionist)
    assertCan(actor, 'registration', 'create');
    if (input.role !== 'STUDENT') throw new DomainError('receptionistStudentsOnly', {}, 403);
    if (actor.role === 'RECEPTIONIST') input = { ...input, branchId: actor.branchId ?? undefined };
  } else {
    assertCan(actor, 'users', 'create');
  }
  // M1 / D13: receptionist creates STUDENT users only, in own branch.
  if (opts.viaRegistration) {
    /* already constrained above */
  } else if (actor.role === 'RECEPTIONIST') {
    if (input.role !== 'STUDENT') throw new DomainError('receptionistStudentsOnly', {}, 403);
    input = { ...input, branchId: actor.branchId ?? undefined };
  } else if (actor.role !== 'ADMIN') {
    throw new ForbiddenError();
  }
  return ctx.tx((tx) =>
    withIdempotency(tx, input.idempotencyKey, 'users.create', async () => {
      if (input.branchId) {
        const b = await tx.branch.findFirst({ where: { id: input.branchId, isActive: true } });
        if (!b) throw new DomainError('branchRequired');
      }
      if (input.role === 'STUDENT') await assertStudentCapacity(tx, ctx.academyId);
      const user = await tx.user.create({
        data: {
          role: input.role,
          email: input.email ?? null,
          phone: input.phone ?? null,
          passwordHash: await hashPassword(newToken()), // unusable until the invite is accepted
          mustChangePassword: false,
          branchId: input.role === 'STUDENT' ? null : (input.branchId ?? null),
          locale: opts.locale,
        },
      });
      if (input.role === 'STUDENT') {
        const year = new Date().getUTCFullYear();
        await tx.studentProfile.create({
          data: {
            userId: user.id,
            studentCode: await nextStudentCode(tx, ctx.academyId, year),
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            homeBranchId: input.branchId!,
            birthDate: input.birthDate,
            gender: input.gender,
            nationalIdEnc: input.nationalId ? encryptField(input.nationalId) : null,
            nationalIdHash: input.nationalId ? hmac(input.nationalId, ctx.academyId) : null,
            guardianName: input.guardianName,
            guardianPhone: input.guardianPhone,
            source: input.source,
            ...(input.consentBy ? { consentAt: new Date(), consentBy: input.consentBy, consentVersion: CONSENT_VERSION } : {}),
          },
        });
      } else if (input.role === 'INSTRUCTOR') {
        await tx.instructorProfile.create({
          data: {
            userId: user.id,
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            specialties: input.specialties ?? [],
            supervisorId: input.supervisorId ?? null,
            branches: { create: (input.branchIds ?? []).map((branchId) => ({ branchId })) },
          },
        });
      } else {
        await tx.staffProfile.create({ data: { userId: user.id, nameAr: input.nameAr, nameEn: input.nameEn, title: input.title } });
      }
      const token = await issueInvite(tx, user.id);
      await notify(tx, {
        userId: user.id,
        type: 'account.created',
        title: 'account.created',
        channels: ['email', 'sms'],
        data: { link: `${opts.appUrl}/${opts.locale}/reset-password?token=${token}` },
      });
      await audit(tx, {
        actor,
        module: 'users',
        action: 'user.create',
        entityType: 'User',
        entityId: user.id,
        after: { role: input.role, email: input.email, phone: input.phone, branchId: input.branchId },
        meta: ctx.meta,
      });
      return { id: user.id };
    }),
  );
}

/** Profile fields (non-privileged). Admin for anyone in scope; a student for self (users.update SELF). */
export async function updateUserProfile(ctx: UserCtx, input: { id: string; nameAr?: string; nameEn?: string; email?: string; phone?: string; locale?: 'ar' | 'en' }) {
  assertCan(ctx.user, 'users', 'update');
  return ctx.tx(async (tx) => {
    const u = await tx.user.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'user'), { id: input.id, deletedAt: null }] }, include: userInclude });
    if (!u) throw new NotFoundError();
    const before = { email: u.email, phone: u.phone, locale: u.locale };
    const contact: Prisma.UserUpdateInput = {};
    if (input.email !== undefined && input.email !== u.email) Object.assign(contact, { email: input.email, emailVerifiedAt: null });
    if (input.phone !== undefined && input.phone !== u.phone) Object.assign(contact, { phone: input.phone, phoneVerifiedAt: null });
    if (input.locale) contact.locale = input.locale;
    await tx.user.update({ where: { id: u.id }, data: contact });
    const names = { ...(input.nameAr ? { nameAr: input.nameAr } : {}), ...(input.nameEn ? { nameEn: input.nameEn } : {}) };
    if (Object.keys(names).length) {
      if (u.studentProfile) await tx.studentProfile.update({ where: { userId: u.id }, data: names });
      else if (u.instructorProfile) await tx.instructorProfile.update({ where: { userId: u.id }, data: names });
      else await tx.staffProfile.update({ where: { userId: u.id }, data: names });
    }
    await audit(tx, { actor: ctx.user, module: 'users', action: 'user.update', entityType: 'User', entityId: u.id, before, after: { ...contact, ...names }, meta: ctx.meta });
  });
}

/**
 * Privilege change (role, branch, supervisor, active) — Admin only, reason required, step-up enforced by the
 * action, audited with before/after, and ALL target sessions revoked in the same transaction.
 */
export async function changePrivileges(
  ctx: UserCtx,
  input: { id: string; role?: Role; branchId?: string | null; supervisorId?: string | null; supervisesAll?: boolean; isActive?: boolean; reason: string },
) {
  assertCan(ctx.user, 'users', 'update');
  if (ctx.user.role !== 'ADMIN') throw new ForbiddenError();
  if (input.id === ctx.user.id && (input.role !== undefined || input.isActive === false)) throw new DomainError('cannotChangeOwnRole', {}, 403);
  return ctx.tx(async (tx) => {
    const u = await tx.user.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'user'), { id: input.id, deletedAt: null }] }, include: { instructorProfile: true, studentProfile: true } });
    if (!u) throw new NotFoundError();
    const role = input.role ?? u.role;
    if (role !== u.role && (u.role === 'STUDENT' || role === 'STUDENT')) throw new DomainError('forbidden', {}, 403); // student ↔ staff swaps need a new account
    const branchId = input.branchId !== undefined ? input.branchId : u.branchId;
    if (role === 'RECEPTIONIST' && !branchId) throw new DomainError('branchRequired');
    const before = { role: u.role, branchId: u.branchId, isActive: u.isActive, supervisesAll: u.supervisesAll, supervisorId: u.instructorProfile?.supervisorId ?? null };
    const data: Prisma.UserUpdateInput = {
      role,
      branch: branchId ? { connect: { id: branchId } } : { disconnect: true },
      isActive: input.isActive ?? u.isActive,
      supervisesAll: role === 'HEAD_INSTRUCTOR' ? (input.supervisesAll ?? u.supervisesAll) : false,
    };
    await tx.user.update({ where: { id: u.id }, data });
    if (role === 'INSTRUCTOR') {
      if (u.instructorProfile) {
        if (input.supervisorId !== undefined) await tx.instructorProfile.update({ where: { userId: u.id }, data: { supervisorId: input.supervisorId } });
      } else {
        const staff = await tx.staffProfile.findFirst({ where: { userId: u.id } });
        await tx.instructorProfile.create({ data: { userId: u.id, nameAr: staff?.nameAr ?? '', nameEn: staff?.nameEn ?? '', supervisorId: input.supervisorId ?? null } });
      }
    } else if (role !== 'STUDENT' && !(await tx.staffProfile.findFirst({ where: { userId: u.id } }))) {
      await tx.staffProfile.create({ data: { userId: u.id, nameAr: u.instructorProfile?.nameAr ?? '', nameEn: u.instructorProfile?.nameEn ?? '' } });
    }
    const after = { role, branchId, isActive: data.isActive, supervisesAll: data.supervisesAll, supervisorId: input.supervisorId ?? before.supervisorId };
    await revokeUserSessions(tx, u.id);
    await audit(tx, { actor: ctx.user, module: 'users', action: 'user.privileges', entityType: 'User', entityId: u.id, before, after, reason: input.reason, meta: ctx.meta });
    return { revokedSessions: true };
  });
}

/** Admin-initiated reset: invalidates password + sessions, sends a fresh set-password link. */
export async function adminResetPassword(ctx: UserCtx, id: string, reason: string, opts: { appUrl: string; locale: string }) {
  assertCan(ctx.user, 'users', 'update');
  if (ctx.user.role !== 'ADMIN') throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const u = await tx.user.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'user'), { id, deletedAt: null }] } });
    if (!u) throw new NotFoundError();
    await tx.user.update({ where: { id }, data: { passwordHash: await hashPassword(newToken()), failedLoginCount: 0, lockedUntil: null } });
    await revokeUserSessions(tx, id);
    const token = await issueInvite(tx, id);
    await notify(tx, { userId: id, type: 'password.reset', title: 'password.reset', channels: ['email', 'sms'], data: { link: `${opts.appUrl}/${opts.locale}/reset-password?token=${token}` } });
    await audit(tx, { actor: ctx.user, module: 'users', action: 'user.reset_password', entityType: 'User', entityId: id, reason, meta: ctx.meta });
  });
}

/** Admin resets a user's 2FA (lost phone): clears TOTP + recovery codes, revokes sessions (docs/12 §2.4). */
export async function adminReset2fa(ctx: UserCtx, id: string, reason: string) {
  assertCan(ctx.user, 'users', 'update');
  if (ctx.user.role !== 'ADMIN') throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const u = await tx.user.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'user'), { id }] } });
    if (!u) throw new NotFoundError();
    await tx.user.update({ where: { id }, data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null } });
    await tx.recoveryCode.deleteMany({ where: { userId: id } });
    await revokeUserSessions(tx, id);
    await audit(tx, { actor: ctx.user, module: 'users', action: 'user.reset_2fa', entityType: 'User', entityId: id, reason, meta: ctx.meta });
    await notify(tx, { userId: id, type: 'security.2faResetChanged', title: 'security.2faResetChanged', channels: ['inApp', 'email'] });
  });
}

/** PDPL erasure / retention (docs/12 §4.5): strip identifiers from the student's account + profile. Records that
 * must be kept (enrollments, payments, receipts, grades, certificates) stay linked to the anonymized profile. */
export async function anonymizeStudentTx(tx: Tx, studentProfileId: string, reason: 'request' | 'retention') {
  const sp = await tx.studentProfile.findFirst({ where: { id: studentProfileId } });
  if (!sp || sp.anonymizedAt) return null;
  const label = reason === 'retention' ? 'Retention' : 'Erased';
  await tx.studentProfile.update({
    where: { id: sp.id },
    data: { nameAr: 'طالب محذوف', nameEn: `${label} student`, birthDate: null, gender: null, nationalIdEnc: null, nationalIdHash: null, guardianName: null, guardianPhone: null, notes: null, photoUrl: null, source: null, anonymizedAt: new Date() },
  });
  await tx.user.update({ where: { id: sp.userId }, data: { email: null, phone: null, isActive: false, deletedAt: new Date(), passwordHash: 'x', totpSecretEnc: null, totpEnabledAt: null, emailVerifiedAt: null, phoneVerifiedAt: null } });
  return { userId: sp.userId };
}

/**
 * Activation-link handover (D64): staff who may create the account get a fresh single-use set-password link to
 * hand over in person / WhatsApp — needed when email/SMS delivery isn't configured. Only for accounts that have
 * never signed in; older unused links are invalidated; step-up at the action layer; audited (the link itself is
 * never stored or logged — only its hash, like every reset token).
 */
export async function issueHandoverLink(ctx: UserCtx, userId: string, opts: { appUrl: string; locale: string }) {
  assertCan(ctx.user, 'users', 'create');
  if (ctx.user.impersonatorId) throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const u = await tx.user.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'user'), { id: userId, deletedAt: null, isActive: true }] } });
    if (!u) throw new NotFoundError();
    if (u.lastLoginAt) throw new DomainError('alreadyActivated', {}, 409);
    if (ctx.user.role !== 'ADMIN' && u.role !== 'STUDENT') throw new ForbiddenError(); // reception: students only
    await tx.passwordResetToken.deleteMany({ where: { userId: u.id, usedAt: null } });
    const token = await issueInvite(tx, u.id);
    await audit(tx, { actor: ctx.user, module: 'users', action: 'user.handover_link', entityType: 'User', entityId: u.id, meta: ctx.meta });
    return { link: `${opts.appUrl}/${opts.locale}/reset-password?token=${token}`, hours: INVITE_HOURS };
  });
}
