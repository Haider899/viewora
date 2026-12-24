import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { ReferralService } from './referral.service.js';
import { PushService } from './push.service.js';
import {
  DEFAULT_BONUS_SETTINGS,
  DEFAULT_CHAT_RETENTION,
  DEFAULT_COMMUNITY_BUTTONS,
  DEFAULT_LANDING_CONTENT,
  DEFAULT_LIVE_POPUP_SETTINGS,
  DEFAULT_NEW_USER_AUTO_CREDIT,
} from './bootstrap.service.js';
import {
  AccountType,
  Currency,
  DepositStatus,
  EntryType,
  LedgerTransactionType,
  WithdrawalStatus,
} from '../types/index.js';

export class AdminService {
  static async getDashboardKpis(fromStr?: string, toStr?: string) {
    // S10: Date-range filter (defaults to Today in UTC/PKT window so Admin sees All-Time + Today/Range side-by-side)
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const resolvedFrom = fromStr && /^\d{4}-\d{2}-\d{2}$/.test(fromStr) ? fromStr : todayIso;
    const resolvedTo = toStr && /^\d{4}-\d{2}-\d{2}$/.test(toStr) ? toStr : todayIso;

    const rangeStart = new Date(`${resolvedFrom}T00:00:00.000Z`);
    const rangeEnd = new Date(`${resolvedTo}T23:59:59.999Z`);
    const onlineCutoff = new Date(Date.now() - 5 * 60 * 1000);

    const [
      totalUsers,
      periodUsers,
      activeUsers,
      suspendedUsers,
      pendingDeposits,
      approvedDeposits,
      periodApprovedDeposits,
      pendingWithdrawals,
      completedWithdrawals,
      periodCompletedWithdrawals,
      totalVideos,
      totalViews,
      periodViews,
      totalRewardClaims,
      rewardClaimsAgg,
      totalRefCommAgg,
      periodRefCommAgg,
      totalMilestoneAgg,
      periodMilestoneAgg,
      totalManualBonusAgg,
      periodManualBonusAgg,
      totalReferralsCount,
      qualifiedReferralsCount,
      periodQualifiedReferralsCount,
      activeSupportAgentsCount,
      onlineSupportAgentsCount,
      waitingSupportChatsCount,
      allSupportConvos,
      periodSupportConvos,
      ledgerAudit,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: rangeStart, lte: rangeEnd } } }),
      prisma.user.count({ where: { status: 'ACTIVE' } }),
      prisma.user.count({ where: { status: 'SUSPENDED' } }),
      prisma.depositRequest.findMany({ where: { status: DepositStatus.PENDING } }),
      prisma.depositRequest.findMany({ where: { status: DepositStatus.APPROVED } }),
      prisma.depositRequest.findMany({
        where: {
          status: DepositStatus.APPROVED,
          OR: [
            { reviewedAt: { gte: rangeStart, lte: rangeEnd } },
            { reviewedAt: null, createdAt: { gte: rangeStart, lte: rangeEnd } },
          ],
        },
      }),
      prisma.withdrawalRequest.findMany({
        where: { status: { in: [WithdrawalStatus.PENDING, WithdrawalStatus.UNDER_REVIEW, WithdrawalStatus.APPROVED, WithdrawalStatus.PROCESSING] } },
      }),
      prisma.withdrawalRequest.findMany({
        where: { status: { in: [WithdrawalStatus.COMPLETED, WithdrawalStatus.PAID] } },
      }),
      prisma.withdrawalRequest.findMany({
        where: {
          status: { in: [WithdrawalStatus.COMPLETED, WithdrawalStatus.PAID] },
          OR: [
            { completedAt: { gte: rangeStart, lte: rangeEnd } },
            { completedAt: null, updatedAt: { gte: rangeStart, lte: rangeEnd } },
          ],
        },
      }),
      prisma.video.count(),
      prisma.rewardClaim.count(),
      prisma.rewardClaim.count({ where: { claimedAt: { gte: rangeStart, lte: rangeEnd } } }),
      prisma.rewardClaim.count(),
      prisma.rewardClaim.aggregate({ _sum: { amountCents: true } }),
      prisma.referralCommission.aggregate({ _sum: { commissionCents: true } }),
      prisma.referralCommission.aggregate({
        where: { createdAt: { gte: rangeStart, lte: rangeEnd } },
        _sum: { commissionCents: true },
      }),
      prisma.referralMilestoneClaim.aggregate({ _sum: { rewardAmountCents: true } }),
      prisma.referralMilestoneClaim.aggregate({
        where: { claimedAt: { gte: rangeStart, lte: rangeEnd } },
        _sum: { rewardAmountCents: true },
      }),
      prisma.ledgerEntry.aggregate({
        where: {
          entryType: 'CREDIT',
          account: { accountType: 'USER_OTHER_REWARDS' },
        },
        _sum: { amountCents: true },
      }),
      prisma.ledgerEntry.aggregate({
        where: {
          entryType: 'CREDIT',
          account: { accountType: 'USER_OTHER_REWARDS' },
          createdAt: { gte: rangeStart, lte: rangeEnd },
        },
        _sum: { amountCents: true },
      }),
      prisma.user.count({ where: { referredById: { not: null } } }),
      prisma.user.count({
        where: {
          referredById: { not: null },
          OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
        },
      }),
      prisma.user.count({
        where: {
          referredById: { not: null },
          createdAt: { gte: rangeStart, lte: rangeEnd },
          OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
        },
      }),
      prisma.user.count({ where: { role: 'SUPPORT_AGENT', status: 'ACTIVE' } }),
      // Round 7 Part 5 #4: Real agent online presence (signed in & active within last 5 minutes)
      prisma.user.count({
        where: {
          role: 'SUPPORT_AGENT',
          status: 'ACTIVE',
          agentAvailability: 'ONLINE',
          lastSeenAt: { gte: onlineCutoff },
        },
      }),
      prisma.supportConversation.count({ where: { status: { in: ['WAITING_FOR_AGENT', 'ESCALATED_TO_ADMIN'] } } }),
      prisma.supportConversation.findMany({ select: { userId: true, guestEmail: true, id: true } }),
      prisma.supportConversation.findMany({
        where: {
          OR: [
            { createdAt: { gte: rangeStart, lte: rangeEnd } },
            { lastMessageAt: { gte: rangeStart, lte: rangeEnd } },
          ],
        },
        select: { userId: true, guestEmail: true, id: true },
      }),
      LedgerService.auditLedgerIntegrity(),
    ]);

    const sumUSD = (items: Array<{ amountCents: number; currency: string }>) => {
      let usd = 0;
      for (const item of items) {
        usd += item.currency === 'USD' ? item.amountCents : Math.round(item.amountCents / 280);
      }
      return { USD: usd, PKR: 0 };
    };

    const countDistinctSupportUsers = (convos: Array<{ userId: string | null; guestEmail: string | null; id: string }>) =>
      new Set(convos.map((c) => c.userId || c.guestEmail || c.id)).size;

    const totalReferralAmountCents = totalRefCommAgg._sum.commissionCents || 0;
    const periodReferralAmountCents = periodRefCommAgg._sum.commissionCents || 0;
    const totalExtraBonusesCents =
      (totalMilestoneAgg._sum.rewardAmountCents || 0) + (totalManualBonusAgg._sum.amountCents || 0);
    const periodExtraBonusesCents =
      (periodMilestoneAgg._sum.rewardAmountCents || 0) + (periodManualBonusAgg._sum.amountCents || 0);

    return {
      dateRange: {
        from: resolvedFrom,
        to: resolvedTo,
        isToday: resolvedFrom === todayIso && resolvedTo === todayIso,
      },
      totalUsers,
      periodUsers,
      activeUsers,
      suspendedUsers,
      pendingDepositsCount: pendingDeposits.length,
      pendingDepositsCents: sumUSD(pendingDeposits),
      verifiedDepositsCents: sumUSD(approvedDeposits),
      periodDepositsCount: periodApprovedDeposits.length,
      periodDepositsCents: sumUSD(periodApprovedDeposits).USD,
      pendingWithdrawalsCount: pendingWithdrawals.length,
      pendingWithdrawalsCents: sumUSD(pendingWithdrawals),
      completedPayoutsCents: sumUSD(completedWithdrawals),
      periodWithdrawalsPaidCount: periodCompletedWithdrawals.length,
      periodWithdrawalsPaidCents: sumUSD(periodCompletedWithdrawals).USD,
      totalVideosCount: totalVideos,
      totalViewsCount: totalViews,
      totalVideoCompletions: totalViews,
      periodVideoCompletions: periodViews,
      totalRewardClaimsCount: totalRewardClaims,
      totalEligibleRewardsCents: rewardClaimsAgg._sum.amountCents || 0,
      totalReferralAmountCents,
      periodReferralAmountCents,
      totalExtraBonusesCents,
      periodExtraBonusesCents,
      totalReferrals: qualifiedReferralsCount,
      allAttributedReferralsCount: totalReferralsCount,
      totalReferralsCount: qualifiedReferralsCount,
      qualifiedReferralsCount,
      periodQualifiedReferralsCount,
      activeSupportAgents: activeSupportAgentsCount,
      activeSupportAgentsCount,
      onlineSupportAgents: onlineSupportAgentsCount,
      onlineSupportAgentsCount,
      waitingSupportChats: waitingSupportChatsCount,
      waitingSupportChatsCount,
      totalSupportContactedUsers: countDistinctSupportUsers(allSupportConvos),
      periodSupportContactedUsers: countDistinctSupportUsers(periodSupportConvos),
      ledgerIntegrity: ledgerAudit.isValid,
      ledgerAnomaliesCount: ledgerAudit.anomalies.length,
    };
  }

  static async getUsers(options: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = options.page || 1;
    const pageSize = options.pageSize || 30;
    const skip = (page - 1) * pageSize;

    const where: any = {};
    if (options.role) where.role = options.role;
    if (options.status) where.status = options.status;
    if (options.search) {
      where.OR = [
        { email: { contains: options.search } },
        { fullName: { contains: options.search } },
        { referralCode: { contains: options.search } },
        { memberCode: { contains: options.search } },
      ];
    }

    const [allMatched, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          memberCode: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          emailVerified: true,
          accountLevel: true,
          accountLockedUntil: true,
          agentAvailability: true,
          referralCode: true,
          registrationIp: true,
          lastLoginIp: true,
          lastSeenAt: true,
          createdAt: true,
          packagePurchases: {
            where: { status: 'ACTIVE' },
            select: { packageName: true, priceCentsPaid: true, currency: true },
          },
          walletAccounts: {
            where: { currency: 'USD' },
            select: { accountType: true, balanceCents: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.count({ where }),
    ]);

    const nowMs = Date.now();
    const ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

    const enriched = allMatched.map((u) => {
      const lastSeenMs = u.lastSeenAt ? u.lastSeenAt.getTime() : 0;
      const isOnline = lastSeenMs > 0 && nowMs - lastSeenMs <= ONLINE_WINDOW_MS;
      const isSuperAdmin = u.role === 'SUPER_ADMIN';
      return {
        ...u,
        registrationIp: isSuperAdmin ? null : u.registrationIp,
        lastLoginIp: isSuperAdmin ? null : u.lastLoginIp,
        isOnline,
        ipAddress: isSuperAdmin ? null : u.lastLoginIp || u.registrationIp || null,
      };
    });

    // Issue #20 & #21: Online members ALWAYS first, then most recently seen, then newest joined
    enriched.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      const aSeen = a.lastSeenAt ? a.lastSeenAt.getTime() : 0;
      const bSeen = b.lastSeenAt ? b.lastSeenAt.getTime() : 0;
      if (aSeen !== bSeen) return bSeen - aSeen;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    const users = enriched.slice(skip, skip + pageSize);
    return { users, total, page, pageSize };
  }

  /**
   * Part 6 #1: Unified Users View Grouped by Actual IP Address
   * - Online users ALWAYS appear at the top.
   * - Users sharing a real IP address are grouped together with the ACTUAL IP shown.
   * - Users without a recorded IP are NOT lumped into one giant fake group; each stands individually.
   * - Every user line includes name, memberCode, totalBalanceCents, activePackageName, accountLevel, isOnline, lastSeenAt, status & restriction.
   */
  static async getIpGroups(search?: string) {
    const where: any = {};
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { fullName: { contains: q } },
        { email: { contains: q } },
        { memberCode: { contains: q } },
        { lastLoginIp: { contains: q } },
        { registrationIp: { contains: q } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        accountLevel: true,
        accountLockedUntil: true,
        registrationIp: true,
        lastLoginIp: true,
        lastSeenAt: true,
        createdAt: true,
        packagePurchases: {
          where: { status: 'ACTIVE' },
          orderBy: { purchasedAt: 'desc' },
          take: 1,
          select: { packageName: true, priceCentsPaid: true },
        },
        walletAccounts: {
          where: { currency: 'USD' },
          select: { accountType: true, balanceCents: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const nowMs = Date.now();
    const ONLINE_WINDOW_MS = 5 * 60 * 1000;
    const byIp = new Map<string, any[]>();
    const unrecordedGroups: any[] = [];

    const unrecordedAccounts: any[] = [];
    for (const u of users) {
      const isSuperAdmin = u.role === 'SUPER_ADMIN';
      const rawIp = isSuperAdmin ? '' : (u.lastLoginIp || u.registrationIp || '').trim();
      const lastSeenMs = u.lastSeenAt ? u.lastSeenAt.getTime() : 0;
      const isOnline = lastSeenMs > 0 && nowMs - lastSeenMs <= ONLINE_WINDOW_MS;
      const isLocked = Boolean(u.accountLockedUntil && u.accountLockedUntil.getTime() > nowMs);
      const isSuspended = u.status === 'SUSPENDED';
      const isRestricted = isSuspended || isLocked;

      const restriction = isSuspended
        ? 'Suspended'
        : isLocked
        ? `Locked until ${u.accountLockedUntil!.toISOString().slice(0, 10)}`
        : null;

      let earningsCents = 0;
      let totalBalanceCents = 0;
      for (const acc of u.walletAccounts) {
        if (['USER_VIDEO_REWARDS', 'USER_REFERRAL', 'USER_OTHER_REWARDS'].includes(acc.accountType)) {
          earningsCents += acc.balanceCents;
        }
        if (
          ['USER_AVAILABLE', 'USER_VIDEO_REWARDS', 'USER_REFERRAL', 'USER_OTHER_REWARDS', 'USER_RESERVED'].includes(
            acc.accountType
          )
        ) {
          totalBalanceCents += acc.balanceCents;
        }
      }

      const accountObj = {
        id: u.id,
        memberCode: u.memberCode || `UID-${u.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        status: u.status,
        accountLevel: u.accountLevel,
        activePackageName: u.packagePurchases[0]?.packageName || null,
        earningsBalanceCents: earningsCents,
        totalBalanceCents,
        ipAddress: rawIp || null,
        isOnline,
        isLocked,
        isSuspended,
        isRestricted,
        restriction,
        accountLockedUntil: u.accountLockedUntil,
        lastSeenAt: u.lastSeenAt,
        createdAt: u.createdAt,
      };

      if (rawIp) {
        if (!byIp.has(rawIp)) byIp.set(rawIp, []);
        byIp.get(rawIp)!.push(accountObj);
      } else {
        // Part 15: Put ALL members with no IP recorded under ONE single clean group (not 18 repeated headers!)
        unrecordedAccounts.push(accountObj);
      }
    }

    if (unrecordedAccounts.length > 0) {
      unrecordedAccounts.sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        const aSeen = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
        const bSeen = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
        return bSeen - aSeen;
      });
      unrecordedGroups.push({
        ipAddress: 'No IP Recorded Yet',
        ip: 'No IP Recorded Yet',
        isUnrecorded: true,
        accountCount: unrecordedAccounts.length,
        onlineCount: unrecordedAccounts.filter((a) => a.isOnline).length,
        restrictedCount: unrecordedAccounts.filter((a) => a.isRestricted).length,
        latestSeenMs: Math.max(0, ...unrecordedAccounts.map((a) => (a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0))),
        accounts: unrecordedAccounts,
      });
    }

    const recordedGroups = Array.from(byIp.entries()).map(([ip, accounts]) => {
      accounts.sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        const aSeen = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
        const bSeen = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
        return bSeen - aSeen;
      });
      const latestSeenMs = Math.max(0, ...accounts.map((a) => (a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0)));
      return {
        ipAddress: ip,
        ip,
        isUnrecorded: false,
        accountCount: accounts.length,
        onlineCount: accounts.filter((a) => a.isOnline).length,
        restrictedCount: accounts.filter((a) => a.isRestricted).length,
        latestSeenMs,
        accounts,
      };
    });

    const allGroups = [...recordedGroups, ...unrecordedGroups];
    // Online users ALWAYS at the top, then shared-IP groups, then most recently active
    allGroups.sort((a, b) => {
      if ((a.onlineCount > 0) !== (b.onlineCount > 0)) return a.onlineCount > 0 ? -1 : 1;
      if (a.onlineCount !== b.onlineCount) return b.onlineCount - a.onlineCount;
      if (a.isUnrecorded !== b.isUnrecorded) return a.isUnrecorded ? 1 : -1;
      if (a.accountCount !== b.accountCount) return b.accountCount - a.accountCount;
      return b.latestSeenMs - a.latestSeenMs;
    });

    return allGroups;
  }

  static async updateUserStatus(adminId: string, userId: string, status: string, reason: string) {
    if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
      throw { statusCode: 400, code: 'INVALID_STATUS', message: 'Status must be ACTIVE or SUSPENDED.' };
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'User not found.' };
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { status },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: `USER_${status}`,
        resourceType: 'User',
        resourceId: userId,
        details: JSON.stringify({ previousStatus: user.status, newStatus: status, reason }),
      },
    });

    return updated;
  }

  static async updateUserRole(adminId: string, userId: string, role: string, reason?: string) {
    // Item #7: Only 3 staff roles (SUPER_ADMIN, ADMIN, SUPPORT_AGENT) + regular USER
    const validRoles = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'USER'];
    if (!validRoles.includes(role)) {
      throw { statusCode: 400, code: 'INVALID_ROLE', message: 'Invalid role specified. Allowed roles: User, Customer Support Agent, Admin.' };
    }

    // Item #22: Strictly allow ONLY ONE Super Admin in the entire system!
    if (role === 'SUPER_ADMIN') {
      const existingSuperAdmin = await prisma.user.findFirst({
        where: { role: 'SUPER_ADMIN', id: { not: userId } },
        select: { id: true, fullName: true },
      });
      if (existingSuperAdmin) {
        throw {
          statusCode: 400,
          code: 'SINGLE_SUPER_ADMIN_ONLY',
          message: 'Only ONE Super Admin account is permitted in the system. Creating a second Super Admin is blocked.',
        };
      }
    }

    if (role === 'SUPPORT_AGENT') {
      const activeAgentsCount = await prisma.user.count({
        where: { role: 'SUPPORT_AGENT', status: 'ACTIVE', id: { not: userId } },
      });
      if (activeAgentsCount >= 10) {
        throw {
          statusCode: 400,
          code: 'SUPPORT_AGENT_LIMIT_REACHED',
          message: 'Maximum limit reached: Only 10 Customer Support Agents are permitted.',
        };
      }
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'User not found.' };
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { role },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'USER_ROLE_UPDATED',
        resourceType: 'User',
        resourceId: userId,
        details: JSON.stringify({ previousRole: user.role, newRole: role, reason }),
      },
    });

    return updated;
  }

  /** Item #21: Permanent User Delete — SUPER_ADMIN ONLY! Ordinary admins may ONLY suspend. */
  static async deleteUserAccount(superAdminId: string, targetUserId: string) {
    if (superAdminId === targetUserId) {
      throw { statusCode: 400, code: 'CANNOT_DELETE_SELF', message: 'You cannot delete your own Super Admin account.' };
    }
    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, fullName: true, email: true, role: true },
    });
    if (!target) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'User not found.' };
    }
    if (target.role === 'SUPER_ADMIN') {
      throw { statusCode: 403, code: 'CANNOT_DELETE_SUPER_ADMIN', message: 'Cannot delete the Super Admin account.' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.video.updateMany({ where: { assignedUserId: targetUserId }, data: { assignedUserId: null } });
      await tx.user.updateMany({ where: { referredById: targetUserId }, data: { referredById: null } });
      await tx.supportConversation.deleteMany({ where: { userId: targetUserId } });
      await tx.customerQuestion.deleteMany({ where: { userId: targetUserId } });
      await tx.user.delete({ where: { id: targetUserId } });
    });

    await prisma.auditLog.create({
      data: {
        userId: superAdminId,
        action: 'USER_DELETED',
        resourceType: 'User',
        resourceId: targetUserId,
        details: JSON.stringify({ deletedName: target.fullName, deletedEmail: target.email, deletedRole: target.role }),
      },
    }).catch(() => {});

    return { deleted: true, id: targetUserId, fullName: target.fullName, email: target.email };
  }

  /**
   * Item #23: Password Powers!
   * - SUPER_ADMIN: can change ANY user's password (including own password, admins, agents, members)
   * - Ordinary Admin (FINANCE_ADMIN / CONTENT_ADMIN): can change USER and SUPPORT_AGENT passwords only
   */
  static async adminChangeUserPassword(
    actorId: string,
    actorRole: string,
    targetUserId: string,
    newPassword: string
  ) {
    if (!newPassword || newPassword.trim().length < 6) {
      throw { statusCode: 400, code: 'WEAK_PASSWORD', message: 'New password must be at least 6 characters.' };
    }
    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, fullName: true, email: true, role: true },
    });
    if (!target) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Target user not found.' };
    }

    if (actorRole !== 'SUPER_ADMIN') {
      if (!['USER', 'SUPPORT_AGENT'].includes(target.role)) {
        throw {
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Only the Super Admin can change Admin or Super Admin passwords.',
        };
      }
    }

    const passwordHash = await bcrypt.hash(newPassword.trim(), 10);
    await prisma.user.update({
      where: { id: targetUserId },
      data: { passwordHash },
    });

    await prisma.auditLog.create({
      data: {
        userId: actorId,
        action: 'ADMIN_PASSWORD_CHANGED',
        resourceType: 'User',
        resourceId: targetUserId,
        details: JSON.stringify({ targetEmail: target.email, targetRole: target.role, actorRole }),
      },
    }).catch(() => {});

    return { updated: true, id: target.id, fullName: target.fullName, email: target.email };
  }

  static async updateAgentAvailability(userId: string, status: string) {
    if (!['ONLINE', 'BUSY', 'OFFLINE'].includes(status)) {
      throw { statusCode: 400, code: 'INVALID_STATUS', message: 'Status must be ONLINE, BUSY, or OFFLINE.' };
    }
    return await prisma.user.update({
      where: { id: userId },
      data: { agentAvailability: status },
    });
  }

  // -------------------------------------------------------------
  // SUPPORT AGENT MANAGEMENT (MAX 10 AGENTS)
  // -------------------------------------------------------------
  static async getSupportAgents() {
    const agents = await prisma.user.findMany({
      where: { role: 'SUPPORT_AGENT' },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        email: true,
        status: true,
        agentAvailability: true,
        lastSeenAt: true,
        createdAt: true,
        assignedSupportTickets: {
          select: {
            id: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            messages: {
              select: { senderType: true, senderId: true, createdAt: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const replyCounts = await prisma.supportMessage.groupBy({
      by: ['senderId'],
      where: { senderType: 'AGENT', senderId: { in: agents.map((a) => a.id) } },
      _count: true,
    });
    const replyMap = new Map(replyCounts.map((r) => [r.senderId, r._count]));

    return agents.map((a) => {
      const totalAssigned = a.assignedSupportTickets.length;
      const activeTickets = a.assignedSupportTickets.filter((t) =>
        ['WAITING_FOR_AGENT', 'AGENT_ACTIVE'].includes(t.status)
      ).length;
      const resolvedList = a.assignedSupportTickets.filter((t) => t.status === 'RESOLVED');
      const resolvedTickets = resolvedList.length;

      // Issue #12: Compute real first-response time & average resolution time in minutes
      const firstResponseMins: number[] = [];
      for (const t of a.assignedSupportTickets) {
        const firstUserMsg = t.messages.find((m) => m.senderType === 'USER');
        const firstAgentMsg = t.messages.find((m) => m.senderType === 'AGENT' && m.senderId === a.id);
        if (firstAgentMsg) {
          const anchor = firstUserMsg ? firstUserMsg.createdAt.getTime() : t.createdAt.getTime();
          const diffMin = Math.max(0, (firstAgentMsg.createdAt.getTime() - anchor) / 60000);
          firstResponseMins.push(diffMin);
        }
      }

      const resolutionMins: number[] = resolvedList.map((t) =>
        Math.max(0, (t.updatedAt.getTime() - t.createdAt.getTime()) / 60000)
      );

      const avgFirstResponseMinutes =
        firstResponseMins.length > 0
          ? Number((firstResponseMins.reduce((s, v) => s + v, 0) / firstResponseMins.length).toFixed(1))
          : null;
      const avgResolutionMinutes =
        resolutionMins.length > 0
          ? Number((resolutionMins.reduce((s, v) => s + v, 0) / resolutionMins.length).toFixed(1))
          : null;

      const isReallyOnline =
        a.status === 'ACTIVE' &&
        a.agentAvailability === 'ONLINE' &&
        Boolean(a.lastSeenAt && Date.now() - a.lastSeenAt.getTime() <= 5 * 60 * 1000);

      return {
        id: a.id,
        memberCode: a.memberCode,
        fullName: a.fullName,
        email: a.email,
        status: a.status,
        agentAvailability: isReallyOnline ? 'ONLINE' : a.agentAvailability === 'BUSY' ? 'BUSY' : 'OFFLINE',
        isOnline: isReallyOnline,
        lastSeenAt: a.lastSeenAt,
        createdAt: a.createdAt,
        performance: {
          totalAssigned,
          activeTickets,
          resolvedTickets,
          totalReplies: replyMap.get(a.id) || 0,
          avgFirstResponseMinutes,
          avgResolutionMinutes,
        },
      };
    });
  }

  static async resetSupportAgentPassword(adminId: string, agentId: string, newPassword: string) {
    if (!newPassword || newPassword.trim().length < 6) {
      throw { statusCode: 400, code: 'WEAK_PASSWORD', message: 'New password must be at least 6 characters.' };
    }
    const agent = await prisma.user.findUnique({ where: { id: agentId } });
    if (!agent || agent.role !== 'SUPPORT_AGENT') {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Support agent not found.' };
    }
    const passwordHash = await bcrypt.hash(newPassword.trim(), 10);
    await prisma.user.update({
      where: { id: agentId },
      data: { passwordHash, status: 'ACTIVE' },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'RESET_SUPPORT_AGENT_PASSWORD',
        resourceType: 'User',
        resourceId: agentId,
        details: JSON.stringify({ email: agent.email, fullName: agent.fullName }),
      },
    });
    return { id: agent.id, email: agent.email, fullName: agent.fullName };
  }

  static async toggleSupportAgentStatus(adminId: string, agentId: string, status: 'ACTIVE' | 'SUSPENDED') {
    const agent = await prisma.user.findUnique({ where: { id: agentId } });
    if (!agent || agent.role !== 'SUPPORT_AGENT') {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Support agent not found.' };
    }
    const updated = await prisma.user.update({
      where: { id: agentId },
      data: {
        status,
        agentAvailability: status === 'ACTIVE' ? 'ONLINE' : 'OFFLINE',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: status === 'ACTIVE' ? 'ACTIVATE_SUPPORT_AGENT' : 'DEACTIVATE_SUPPORT_AGENT',
        resourceType: 'User',
        resourceId: agentId,
        details: JSON.stringify({ email: agent.email, status }),
      },
    });
    return updated;
  }

  static async createSupportAgent(
    adminId: string,
    data: { fullName: string; email: string; password?: string; existingUserId?: string }
  ) {
    const activeAgentsCount = await prisma.user.count({
      where: { role: 'SUPPORT_AGENT', status: 'ACTIVE' },
    });
    if (activeAgentsCount >= 10) {
      throw {
        statusCode: 400,
        code: 'AGENT_LIMIT_REACHED',
        message: 'Maximum 10 Customer Support Agents allowed.',
      };
    }

    if (data.existingUserId) {
      return await this.updateUserRole(adminId, data.existingUserId, 'SUPPORT_AGENT', 'Added to Support Agent roster');
    }

    const email = data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return await this.updateUserRole(adminId, existing.id, 'SUPPORT_AGENT', 'Promoted existing account to Support Agent');
    }

    const passwordHash = await bcrypt.hash(data.password || 'Support@2026', 10);
    const suffix = Math.random().toString(36).substring(2, 8).toUpperCase();

    const agent = await prisma.user.create({
      data: {
        email,
        fullName: data.fullName.trim(),
        passwordHash,
        role: 'SUPPORT_AGENT',
        status: 'ACTIVE',
        emailVerified: true,
        agentAvailability: 'ONLINE',
        referralCode: `SUP-${suffix}`,
        memberCode: `UID-${suffix}`,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'CREATE_SUPPORT_AGENT',
        resourceType: 'User',
        resourceId: agent.id,
        details: JSON.stringify({ email: agent.email, fullName: agent.fullName }),
      },
    });

    return agent;
  }

  static async removeSupportAgent(adminId: string, agentId: string) {
    const agent = await prisma.user.findUnique({ where: { id: agentId } });
    if (!agent || agent.role !== 'SUPPORT_AGENT') {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Support agent not found.' };
    }

    const updated = await prisma.user.update({
      where: { id: agentId },
      data: { role: 'USER', agentAvailability: 'OFFLINE' },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'REMOVE_SUPPORT_AGENT',
        resourceType: 'User',
        resourceId: agentId,
        details: JSON.stringify({ email: agent.email, previousRole: 'SUPPORT_AGENT', newRole: 'USER' }),
      },
    });

    return updated;
  }

  // -------------------------------------------------------------
  // ADMIN WALLET ADJUSTMENT (4 CATEGORIES, CREDIT/DEBIT + AUDIT)
  // -------------------------------------------------------------
  static async adjustUserWallet(
    adminId: string,
    payload: {
      userId: string;
      walletCategory: 'USER_AVAILABLE' | 'USER_REFERRAL' | 'USER_VIDEO_REWARDS' | 'USER_OTHER_REWARDS';
      direction: 'CREDIT' | 'DEBIT';
      amountCents: number;
      reason: string;
    }
  ) {
    const validCategories = ['USER_AVAILABLE', 'USER_REFERRAL', 'USER_VIDEO_REWARDS', 'USER_OTHER_REWARDS'];
    if (!validCategories.includes(payload.walletCategory)) {
      throw { statusCode: 400, code: 'INVALID_WALLET', message: 'Invalid wallet category selected.' };
    }
    if (!['CREDIT', 'DEBIT'].includes(payload.direction)) {
      throw { statusCode: 400, code: 'INVALID_DIRECTION', message: 'Direction must be CREDIT or DEBIT.' };
    }
    if (!Number.isInteger(payload.amountCents) || payload.amountCents <= 0) {
      throw { statusCode: 400, code: 'INVALID_AMOUNT', message: 'Amount must be a positive USD value.' };
    }
    if (!payload.reason || payload.reason.trim().length < 3) {
      throw { statusCode: 400, code: 'REASON_REQUIRED', message: 'A clear audit reason is required.' };
    }

    const [targetUser, adminUser] = await Promise.all([
      prisma.user.findUnique({ where: { id: payload.userId } }),
      prisma.user.findUnique({ where: { id: adminId } }),
    ]);

    if (!targetUser) {
      throw { statusCode: 404, code: 'USER_NOT_FOUND', message: 'Target user not found.' };
    }

    const cleanReason = payload.reason.trim();
    const categoryLabelMap: Record<string, string> = {
      USER_AVAILABLE: 'Account Credits (Main Wallet)',
      USER_REFERRAL: 'Referral Rewards Wallet',
      USER_VIDEO_REWARDS: 'Video Rewards Wallet',
      USER_OTHER_REWARDS: 'Approved Other Rewards Wallet',
    };
    const label = categoryLabelMap[payload.walletCategory];

    const result = await prisma.$transaction(async (tx) => {
      const userAccount = await LedgerService.getOrCreateAccount(
        tx,
        payload.walletCategory as AccountType,
        Currency.USD,
        targetUser.id
      );

      if (payload.direction === 'DEBIT' && userAccount.balanceCents < payload.amountCents) {
        throw {
          statusCode: 400,
          code: 'INSUFFICIENT_FUNDS',
          message: `Cannot debit $${(payload.amountCents / 100).toFixed(2)} USD. Current ${label} balance is $${(userAccount.balanceCents / 100).toFixed(2)} USD.`,
        };
      }

      const sysAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.SYSTEM_ADJUSTMENT,
        Currency.USD,
        null
      );

      const ref = `ADM-ADJ-${targetUser.id.slice(0, 6)}-${Date.now()}`;
      const isCredit = payload.direction === 'CREDIT';

      const ledgerTx = await LedgerService.postTransaction(
        {
          reference: ref,
          transactionType: LedgerTransactionType.ADJUSTMENT,
          currency: Currency.USD,
          description: `Admin ${payload.direction} on ${label} by ${adminUser?.fullName || 'Admin'}: ${cleanReason}`,
          postedById: adminId,
          entries: [
            {
              accountId: isCredit ? sysAccount.id : userAccount.id,
              entryType: EntryType.DEBIT,
              amountCents: payload.amountCents,
            },
            {
              accountId: isCredit ? userAccount.id : sysAccount.id,
              entryType: EntryType.CREDIT,
              amountCents: payload.amountCents,
            },
          ],
        },
        tx
      );

      // Item #8: Track admin-given Credit / Bonus so purchases paid with admin money never generate sponsor commissions
      if (payload.walletCategory === 'USER_AVAILABLE') {
        const curAdminCredit = (targetUser as any).adminCreditCents ?? 0;
        const nextAdminCredit = isCredit
          ? curAdminCredit + payload.amountCents
          : Math.max(0, curAdminCredit - payload.amountCents);
        await tx.user.update({
          where: { id: targetUser.id },
          data: { adminCreditCents: nextAdminCredit },
        });
      } else if (payload.walletCategory === 'USER_OTHER_REWARDS') {
        const curAdminBonus = (targetUser as any).adminBonusCents ?? 0;
        const nextAdminBonus = isCredit
          ? curAdminBonus + payload.amountCents
          : Math.max(0, curAdminBonus - payload.amountCents);
        await tx.user.update({
          where: { id: targetUser.id },
          data: { adminBonusCents: nextAdminBonus },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: `WALLET_ADJUSTMENT_${payload.direction}`,
          resourceType: 'WalletAccount',
          resourceId: userAccount.id,
          details: JSON.stringify({
            adminId,
            adminName: adminUser?.fullName || 'Administrator',
            targetUserId: targetUser.id,
            targetUserName: targetUser.fullName,
            walletCategory: payload.walletCategory,
            walletLabel: label,
            source: isCredit ? 'SYSTEM_ADJUSTMENT' : payload.walletCategory,
            destination: isCredit ? payload.walletCategory : 'SYSTEM_ADJUSTMENT',
            direction: payload.direction,
            amountCents: payload.amountCents,
            amountUSD: (payload.amountCents / 100).toFixed(2),
            reason: cleanReason,
            reference: ref,
          }),
        },
      });

      return { reference: ref, ledgerTxId: ledgerTx.id };
    });

    await NotificationService.send({
      userId: targetUser.id,
      eventKey: 'rewardCredited',
      title: `Wallet ${payload.direction === 'CREDIT' ? 'Credited' : 'Debited'} by Admin`,
      message: `${payload.direction === 'CREDIT' ? '+' : '-'}$${(payload.amountCents / 100).toFixed(2)} USD in ${label}. Reason: ${cleanReason}`,
      type: payload.direction === 'CREDIT' ? 'SUCCESS' : 'WARNING',
    });

    return result;
  }

  // -------------------------------------------------------------
  // BONUS SETTINGS & LANDING PAGE CMS & REPORTS
  // -------------------------------------------------------------
  static async getBonusSettings() {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'BONUS_SETTINGS' } });
    if (!row) return DEFAULT_BONUS_SETTINGS;
    try {
      const parsed = JSON.parse(row.value);
      return {
        ...DEFAULT_BONUS_SETTINGS,
        ...parsed,
        accountLevelBonus: {
          ...DEFAULT_BONUS_SETTINGS.accountLevelBonus,
          ...(parsed.accountLevelBonus || {}),
        },
        videoBonus: {
          ...DEFAULT_BONUS_SETTINGS.videoBonus,
          ...(parsed.videoBonus || {}),
          levelPercentages: {
            ...DEFAULT_BONUS_SETTINGS.videoBonus.levelPercentages,
            ...(parsed.videoBonus?.levelPercentages || {}),
          },
        },
        referralBonus: {
          ...DEFAULT_BONUS_SETTINGS.referralBonus,
          ...(parsed.referralBonus || {}),
        },
      };
    } catch {
      return DEFAULT_BONUS_SETTINGS;
    }
  }

  static async updateBonusSettings(adminId: string, settings: any) {
    const current = await this.getBonusSettings();
    const merged = {
      ...current,
      ...settings,
      accountLevelBonus: {
        ...current.accountLevelBonus,
        ...(settings.accountLevelBonus || {}),
      },
      videoBonus: {
        ...current.videoBonus,
        ...(settings.videoBonus || {}),
        levelPercentages: {
          ...current.videoBonus.levelPercentages,
          ...(settings.videoBonus?.levelPercentages || {}),
        },
      },
      referralBonus: {
        ...current.referralBonus,
        ...(settings.referralBonus || {}),
      },
    };
    await prisma.systemSetting.upsert({
      where: { key: 'BONUS_SETTINGS' },
      update: { value: JSON.stringify(merged), updatedAt: new Date() },
      create: {
        key: 'BONUS_SETTINGS',
        value: JSON.stringify(merged),
        description: 'Configurable Account/Level Bonus, Video Bonus, and Referral Bonus policies',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_BONUS_SETTINGS',
        resourceType: 'SystemSetting',
        resourceId: 'BONUS_SETTINGS',
        details: JSON.stringify(merged),
      },
    });

    return merged;
  }

  static async getLandingContent() {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'LANDING_CONTENT' } });
    if (!row) return DEFAULT_LANDING_CONTENT;
    try {
      return { ...DEFAULT_LANDING_CONTENT, ...JSON.parse(row.value) };
    } catch {
      return DEFAULT_LANDING_CONTENT;
    }
  }

  static async updateLandingContent(adminId: string, content: any) {
    const merged = { ...(await this.getLandingContent()), ...content };
    await prisma.systemSetting.upsert({
      where: { key: 'LANDING_CONTENT' },
      update: { value: JSON.stringify(merged), updatedAt: new Date() },
      create: {
        key: 'LANDING_CONTENT',
        value: JSON.stringify(merged),
        description: 'Editable landing page hero, video preview, rewards, and contact section content',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_LANDING_CONTENT',
        resourceType: 'SystemSetting',
        resourceId: 'LANDING_CONTENT',
        details: JSON.stringify(merged),
      },
    });

    return merged;
  }

  static async getReportsSummary(from?: string, to?: string) {
    const dateFilter: any = {};
    if (from) dateFilter.gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      dateFilter.lte = end;
    }
    const createdAtWhere = Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {};

    // Item #25: Lightweight scalar select (omitting multi-MB base64 proofImageUrl/payoutProofUrl blobs) so Reports loads in < 0.3s!
    const [deposits, withdrawals, purchases, revenueEvents, rewardClaims, commissions, levelChanges, adjustments, usersByLevel, walletLiabilities, ledgerAudit, dailyBonusTxs] =
      await Promise.all([
        prisma.depositRequest.findMany({
          where: createdAtWhere,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            amountCents: true,
            currency: true,
            status: true,
            transactionRef: true,
            createdAt: true,
            user: { select: { fullName: true, email: true, memberCode: true } },
            paymentMethod: { select: { name: true } },
          },
        }),
        prisma.withdrawalRequest.findMany({
          where: createdAtWhere,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            amountCents: true,
            currency: true,
            payoutMethod: true,
            status: true,
            payoutRef: true,
            createdAt: true,
            user: { select: { fullName: true, email: true, memberCode: true } },
          },
        }),
        prisma.packagePurchase.findMany({
          where: Object.keys(dateFilter).length > 0 ? { purchasedAt: dateFilter } : {},
          select: {
            id: true,
            packageName: true,
            priceCentsPaid: true,
            purchasedAt: true,
            user: { select: { fullName: true, email: true } },
          },
        }),
        prisma.revenueEvent.findMany({ where: createdAtWhere, select: { amountCents: true } }),
        prisma.rewardClaim.findMany({
          where: Object.keys(dateFilter).length > 0 ? { claimedAt: dateFilter } : {},
          orderBy: { claimedAt: 'desc' },
          select: {
            id: true,
            amountCents: true,
            claimedAt: true,
            user: { select: { fullName: true, email: true } },
            video: { select: { title: true } },
          },
        }),
        prisma.referralCommission.findMany({
          where: createdAtWhere,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            commissionCents: true,
            ratePercent: true,
            createdAt: true,
            beneficiary: { select: { fullName: true, email: true } },
            sourceUser: { select: { fullName: true } },
          },
        }),
        prisma.accountLevelHistory.findMany({
          where: createdAtWhere,
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            oldLevel: true,
            newLevel: true,
            reason: true,
            createdAt: true,
            user: { select: { fullName: true, email: true } },
          },
        }),
        prisma.auditLog.findMany({
          where: { ...createdAtWhere, action: { startsWith: 'WALLET_ADJUSTMENT' } },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            action: true,
            details: true,
            createdAt: true,
            user: { select: { fullName: true, email: true } },
          },
        }),
        prisma.user.groupBy({ by: ['accountLevel'], _count: true }),
        prisma.walletAccount.groupBy({
          by: ['accountType'],
          where: { userId: { not: null }, currency: 'USD' },
          _sum: { balanceCents: true },
        }),
        LedgerService.auditLedgerIntegrity(),
        prisma.ledgerTransaction.findMany({
          where: {
            ...createdAtWhere,
            reference: { startsWith: 'DAILY-BONUS-' },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            entries: {
              where: { entryType: 'CREDIT' },
              include: {
                account: {
                  include: { user: { select: { fullName: true, email: true, accountLevel: true } } },
                },
              },
            },
          },
        }),
      ]);

    const approvedDepositsCents = deposits.filter((d) => d.status === 'APPROVED').reduce((s, d) => s + d.amountCents, 0);
    const completedWithdrawalsCents = withdrawals.filter((w) => w.status === 'COMPLETED' || w.status === 'PAID').reduce((s, w) => s + w.amountCents, 0);
    // Use RevenueEvent.amountCents (actual paid delta, never double-counting upgraded tier values)
    const packageRevenueCents =
      revenueEvents.length > 0
        ? revenueEvents.reduce((s, r) => s + r.amountCents, 0)
        : purchases.reduce((s, p) => s + p.priceCentsPaid, 0);
    const videoRewardsCents = rewardClaims.reduce((s, r) => s + r.amountCents, 0);
    const referralCommissionsCents = commissions.reduce((s, c) => s + c.commissionCents, 0);
    const dailyBonusCents = dailyBonusTxs.reduce((s, t) => s + (t.entries[0]?.amountCents || 0), 0);

    const liabilityByType: Record<string, number> = {};
    let totalUserLiabilityCents = 0;
    for (const row of walletLiabilities) {
      const val = row._sum.balanceCents || 0;
      liabilityByType[row.accountType] = val;
      totalUserLiabilityCents += val;
    }

    const approvedDepositsUSD = approvedDepositsCents / 100;
    const completedWithdrawalsUSD = completedWithdrawalsCents / 100;
    const packageRevenueUSD = packageRevenueCents / 100;
    const videoRewardsPaidUSD = videoRewardsCents / 100;
    const referralCommissionsUSD = referralCommissionsCents / 100;

    return {
      // Top-level convenience fields + nested totals for full compatibility
      approvedDepositsCents,
      approvedDepositsCount: deposits.filter((d) => d.status === 'APPROVED').length,
      completedWithdrawalsCents,
      completedWithdrawalsCount: withdrawals.filter((w) => w.status === 'COMPLETED' || w.status === 'PAID').length,
      videoRewardsCents,
      videoCompletionsCount: rewardClaims.length,
      referralCommissionsCents,
      totals: {
        approvedDepositsCount: deposits.filter((d) => d.status === 'APPROVED').length,
        approvedDepositsUSD,
        pendingDepositsCount: deposits.filter((d) => d.status === 'PENDING').length,
        completedWithdrawalsCount: withdrawals.filter((w) => w.status === 'COMPLETED' || w.status === 'PAID').length,
        completedWithdrawalsUSD,
        pendingWithdrawalsCount: withdrawals.filter((w) => !['COMPLETED', 'PAID', 'REJECTED', 'FAILED', 'CANCELLED'].includes(w.status)).length,
        packagePurchasesCount: purchases.length,
        packageRevenueUSD,
        videoRewardsCount: rewardClaims.length,
        videoRewardsPaidUSD,
        referralCommissionsCount: commissions.length,
        referralCommissionsUSD,
        dailyBonusPaidUSD: dailyBonusCents / 100,
        levelChangesCount: levelChanges.length,
        walletAdjustmentsCount: adjustments.length,
      },
      reconciliation: {
        ledgerBalanced: ledgerAudit.isValid,
        anomaliesCount: ledgerAudit.anomalies.length,
        totalApprovedDepositsUSD: approvedDepositsUSD,
        totalSettledWithdrawalsUSD: completedWithdrawalsUSD,
        netCashFlowUSD: (approvedDepositsCents - completedWithdrawalsCents) / 100,
        totalUserLiabilityUSD: totalUserLiabilityCents / 100,
        mainWalletsUSD: (liabilityByType['USER_AVAILABLE'] || 0) / 100,
        videoRewardsWalletsUSD: (liabilityByType['USER_VIDEO_REWARDS'] || 0) / 100,
        referralWalletsUSD: (liabilityByType['USER_REFERRAL'] || 0) / 100,
        reservedHoldsUSD: (liabilityByType['USER_RESERVED'] || 0) / 100,
        otherRewardsWalletsUSD: (liabilityByType['USER_OTHER_REWARDS'] || 0) / 100,
      },
      bonusHistory: [
        ...dailyBonusTxs.map((t) => ({
          id: t.id,
          category: 'Daily Level Bonus',
          userName: t.entries[0]?.account?.user?.fullName || 'Member',
          userEmail: t.entries[0]?.account?.user?.email || '',
          amountUSD: (t.entries[0]?.amountCents || 0) / 100,
          description: t.description,
          createdAt: t.createdAt,
        })),
        ...rewardClaims.slice(0, 30).map((r) => ({
          id: r.id,
          category: 'Video Reward',
          userName: r.user?.fullName || 'Member',
          userEmail: r.user?.email || '',
          amountUSD: r.amountCents / 100,
          description: `Completed: ${r.video?.title || 'Video'}`,
          createdAt: r.claimedAt,
        })),
        ...commissions.slice(0, 30).map((c) => ({
          id: c.id,
          category: 'Referral Commission',
          userName: c.beneficiary?.fullName || 'Member',
          userEmail: c.beneficiary?.email || '',
          amountUSD: c.commissionCents / 100,
          description: `${c.ratePercent}% from ${c.sourceUser?.fullName || 'Referral'}`,
          createdAt: c.createdAt,
        })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      usersByLevel,
      recentDeposits: deposits.slice(0, 50),
      recentWithdrawals: withdrawals.slice(0, 50),
      recentAdjustments: adjustments.slice(0, 50),
      recentLevelChanges: levelChanges.slice(0, 50),
    };
  }

  static async getSystemSettings() {
    // Filter out legacy PKR settings so UI remains cleanly USD-only
    return await prisma.systemSetting.findMany({
      where: {
        key: {
          notIn: [
            'EXCHANGE_RATE_USD_PKR',
            'MIN_WITHDRAWAL_PKR_CENTS',
            'REFERRAL_CONFIG',
            'BONUS_SETTINGS',
            'NOTIFICATION_SETTINGS',
            'LANDING_CONTENT',
            'LIVE_POPUP_SETTINGS',
            'DEFAULT_THEME',
            'NEW_USER_AUTO_CREDIT',
            'CHAT_RETENTION_SETTINGS',
            'COMMUNITY_BUTTONS',
          ],
        },
      },
      orderBy: { key: 'asc' },
    });
  }

  static async updateSystemSetting(adminId: string, key: string, value: string) {
    const updated = await prisma.systemSetting.upsert({
      where: { key },
      update: { value, updatedAt: new Date() },
      create: { key, value },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_SYSTEM_SETTING',
        resourceType: 'SystemSetting',
        resourceId: key,
        details: JSON.stringify({ key, value }),
      },
    });

    return updated;
  }

  static async getAuditLogs(page = 1, pageSize = 50, actionFilter?: string, search?: string) {
    const skip = (page - 1) * pageSize;
    const where: any = {};
    if (actionFilter && actionFilter !== 'ALL') {
      where.action = { contains: actionFilter };
    }
    const q = (search || '').trim();
    if (q) {
      // Fix #6: Match target users by name, email, or memberCode so searching ANY user's name/email finds ALL their audit history!
      const matchedUsers = await prisma.user.findMany({
        where: {
          OR: [
            { fullName: { contains: q } },
            { email: { contains: q } },
            { memberCode: { contains: q } },
          ],
        },
        select: { id: true, fullName: true, email: true },
        take: 25,
      });

      const orClauses: any[] = [
        { action: { contains: q } },
        { resourceType: { contains: q } },
        { details: { contains: q } },
        { user: { fullName: { contains: q } } },
        { user: { email: { contains: q } } },
      ];

      if (matchedUsers.length > 0) {
        const matchedIds = matchedUsers.map((u) => u.id);
        orClauses.push({ userId: { in: matchedIds } });
        orClauses.push({ resourceId: { in: matchedIds } });
        for (const u of matchedUsers) {
          orClauses.push({ details: { contains: u.id } });
          if (u.fullName) orClauses.push({ details: { contains: u.fullName } });
          if (u.email) orClauses.push({ details: { contains: u.email } });
        }
      }

      where.OR = orClauses;
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, fullName: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return { logs, total, page, pageSize };
  }

  static async getUserFinancialDossier(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        accountLevel: true,
        accountLockedUntil: true,
        referralCode: true,
        registrationIp: true,
        lastLoginIp: true,
        lastSeenAt: true,
        createdAt: true,
        referredBy: {
          select: { id: true, fullName: true, email: true, referralCode: true },
        },
        packagePurchases: {
          where: { status: 'ACTIVE' },
          orderBy: { purchasedAt: 'desc' },
          take: 1,
          include: { package: true },
        },
      },
    });

    if (!user) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'User not found.' };
    }

    const balanceSummary = await LedgerService.getUserWalletSummary(userId);
    const usdSummary = balanceSummary.USD || {
      availableCents: 0,
      videoRewardsCents: 0,
      otherRewardsCents: 0,
      reservedCents: 0,
      referralCents: 0,
      totalCents: 0,
    };

    // Item #25: Fast indexed dossier queries (< 0.5s instead of 8s full-table AuditLog scan)
    const [deposits, withdrawals, videoClaims, directReferrals, userTransactions, levelHistory, lockHistory, milestoneClaims, userAuditLogs, directMessages, rankProgress] =
      await Promise.all([
        prisma.depositRequest.findMany({
          where: { userId },
          include: { paymentMethod: { select: { name: true, code: true } } },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        prisma.withdrawalRequest.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        prisma.rewardClaim.findMany({
          where: { userId },
          include: { video: { select: { title: true, durationSeconds: true, category: true } } },
          orderBy: { claimedAt: 'desc' },
          take: 100,
        }),
        prisma.user.findMany({
          where: { referredById: userId },
          select: {
            id: true,
            fullName: true,
            email: true,
            accountLevel: true,
            status: true,
            isQualifiedReferral: true,
            createdAt: true,
            depositRequests: {
              where: { status: 'APPROVED' },
              select: { amountCents: true, currency: true },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        LedgerService.getUserTransactions(userId, { pageSize: 200 }),
        prisma.accountLevelHistory.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
        prisma.accountLockHistory.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
        prisma.referralMilestoneClaim.findMany({
          where: { userId },
          orderBy: { claimedAt: 'desc' },
        }),
        prisma.auditLog.findMany({
          where: {
            OR: [{ resourceId: userId }, { userId }],
          },
          include: { user: { select: { fullName: true, email: true, role: true } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        prisma.adminDirectMessage.findMany({
          where: { recipientId: userId },
          include: { sender: { select: { fullName: true, role: true } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        ReferralService.getReferralRankAndProgress(userId).catch(() => null),
      ]);

    // Resolve admin actor names for deposits, withdrawals, level changes, and locks
    const actorIds = Array.from(
      new Set(
        [
          ...deposits.map((d) => d.reviewedById),
          ...withdrawals.map((w) => w.reviewedById),
          ...levelHistory.map((h) => h.adjustedById),
          ...lockHistory.map((l) => l.performedById),
        ].filter((id): id is string => Boolean(id && id !== 'SYSTEM'))
      )
    );
    const actors = actorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, fullName: true, email: true, role: true },
        })
      : [];
    const actorMap = new Map(actors.map((a) => [a.id, `${a.fullName} (${a.role})`]));
    const resolveActor = (id?: string | null) => {
      if (!id) return null;
      if (id === 'SYSTEM') return 'System Auto';
      return actorMap.get(id) || id;
    };

    const totalDepositsApprovedUSD = deposits
      .filter((d) => d.status === 'APPROVED')
      .reduce((sum, d) => sum + d.amountCents, 0);

    const totalWithdrawalsPaidUSD = withdrawals
      .filter((w) => w.status === 'COMPLETED' || w.status === 'PAID')
      .reduce((sum, w) => sum + w.amountCents, 0);

    const pendingWithdrawalUSD = withdrawals
      .filter((w) => ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'].includes(w.status))
      .reduce((sum, w) => sum + w.amountCents, 0);

    const totalVideoRewardsUSD = videoClaims.reduce((sum, c) => sum + c.amountCents, 0);

    const qualifiedReferralsCount = rankProgress?.qualifiedReferrals ?? directReferrals.filter((r) => r.isQualifiedReferral).length;
    // Item #12: Use the EXACT same ReferralService rank table as the Member Referrals page!
    const referralRank = rankProgress?.currentRank || 'New Member';

    // Unified Activity Timeline
    const activityTimeline = [
      ...levelHistory.map((h) => ({
        type: 'LEVEL_CHANGE',
        title: `Account Level: ${h.oldLevel} → ${h.newLevel}`,
        detail: `${h.reason || 'Qualification update'} • By: ${resolveActor(h.adjustedById) || 'System'}`,
        createdAt: h.createdAt,
      })),
      ...lockHistory.map((l) => ({
        type: 'ACCOUNT_LOCK',
        title: `Account ${l.action}${l.durationDays ? ` (${l.durationDays} days)` : ''}`,
        detail: `${l.reason || ''} • By: ${resolveActor(l.performedById) || 'Admin'}`,
        createdAt: l.createdAt,
      })),
      ...milestoneClaims.map((m) => ({
        type: 'RANK_MILESTONE',
        title: `Referral Milestone Unlocked: ${m.rankName} (+$${(m.rewardAmountCents / 100).toFixed(2)} USD)`,
        detail: `${m.qualifiedCount} qualified referrals reached`,
        createdAt: m.claimedAt,
      })),
      ...deposits.map((d) => ({
        type: 'DEPOSIT',
        title: `Deposit $${(d.amountCents / 100).toFixed(2)} USD — ${d.status}`,
        detail: `Ref: ${d.transactionRef}${d.reviewedById ? ` • Reviewed by: ${resolveActor(d.reviewedById)}` : ''}${d.rejectionReason ? ` • Reason: ${d.rejectionReason}` : ''}`,
        createdAt: d.reviewedAt || d.createdAt,
      })),
      ...withdrawals.map((w) => ({
        type: 'WITHDRAWAL',
        title: `Withdrawal $${(w.amountCents / 100).toFixed(2)} USD — ${w.status}`,
        detail: `${w.payoutMethod}${w.payoutRef ? ` • Payout Ref: ${w.payoutRef}` : ''}${w.reviewedById ? ` • Processed by: ${resolveActor(w.reviewedById)}` : ''}${w.rejectionReason ? ` • Reason: ${w.rejectionReason}` : ''}`,
        createdAt: w.completedAt || w.createdAt,
      })),
      ...userAuditLogs.map((a) => ({
        type: a.action,
        title: a.action.replace(/_/g, ' '),
        detail: `Actor: ${a.user ? `${a.user.fullName} (${a.user.role})` : 'System'} • ${a.details || ''}`,
        createdAt: a.createdAt,
      })),
      ...directMessages.map((dm) => ({
        type: 'ADMIN_DIRECT_MESSAGE',
        title: `Admin Message: ${dm.subject}`,
        detail: `${dm.message}${dm.attachmentUrl ? ' [Screenshot attached]' : ''} • Sent by: ${dm.sender?.fullName || 'Admin'} (${dm.isRead ? 'Read' : 'Unread'})`,
        createdAt: dm.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 60);

    const nowMs = Date.now();
    const isOnline = Boolean(user.lastSeenAt && nowMs - user.lastSeenAt.getTime() <= 5 * 60 * 1000);
    const isLocked = Boolean(user.accountLockedUntil && user.accountLockedUntil.getTime() > nowMs);
    const activePurchase = user.packagePurchases[0] || null;

    return {
      user: {
        ...user,
        registrationIp: user.role === 'SUPER_ADMIN' ? null : user.registrationIp,
        lastLoginIp: user.role === 'SUPER_ADMIN' ? null : user.lastLoginIp,
        memberCode: user.memberCode || `UID-${user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
        referralRank,
        isOnline,
        isLocked,
        ipAddress: user.role === 'SUPER_ADMIN' ? null : user.lastLoginIp || user.registrationIp || null,
        activePackageName: activePurchase?.packageName || null,
        activePackagePriceUSD: activePurchase ? (activePurchase.priceCentsPaid / 100) : null,
      },
      balances: {
        availableUSD: usdSummary.availableCents / 100,
        videoRewardsUSD: (usdSummary.videoRewardsCents || 0) / 100,
        otherRewardsUSD: (usdSummary.otherRewardsCents || 0) / 100,
        reservedUSD: usdSummary.reservedCents / 100,
        referralUSD: usdSummary.referralCents / 100,
        totalUSD: usdSummary.totalCents / 100,
      },
      totals: {
        totalDepositsApprovedUSD: totalDepositsApprovedUSD / 100,
        totalWithdrawalsPaidUSD: totalWithdrawalsPaidUSD / 100,
        totalVideoRewardsUSD: (usdSummary.videoRewardsCents || 0) / 100, // Show actual wallet balance including admin adjustments (F13)
        totalVideoClaimsUSD: totalVideoRewardsUSD / 100,
        pendingWithdrawalUSD: pendingWithdrawalUSD / 100,
      },
      levelHistory: levelHistory.map((h) => ({
        ...h,
        adjustedByName: resolveActor(h.adjustedById),
      })),
      lockHistory: lockHistory.map((l) => ({
        ...l,
        performedByName: resolveActor(l.performedById),
      })),
      rankHistory: milestoneClaims.map((m) => ({
        ...m,
        rewardUSD: m.rewardAmountCents / 100,
      })),
      activityTimeline,
      directMessages: directMessages.map((dm) => ({
        id: dm.id,
        subject: dm.subject,
        message: dm.message,
        attachmentUrl: dm.attachmentUrl,
        attachmentName: dm.attachmentName,
        isRead: dm.isRead,
        senderName: dm.sender?.fullName || 'Admin',
        createdAt: dm.createdAt,
      })),
      deposits: deposits.map((d) => ({
        id: d.id,
        amountUSD: d.amountCents / 100,
        rawAmount: d.amountCents / 100,
        currency: 'USD',
        gateway: d.paymentMethod?.name || 'Manual USD Gateway',
        status: d.status,
        transactionRef: d.transactionRef,
        proofImageUrl: d.proofImageUrl,
        rejectionReason: d.rejectionReason,
        createdAt: d.createdAt,
        reviewedAt: d.reviewedAt,
        reviewedByName: resolveActor(d.reviewedById),
      })),
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        amountUSD: w.amountCents / 100,
        rawAmount: w.amountCents / 100,
        currency: 'USD',
        payoutMethod: w.payoutMethod,
        accountTitle: w.accountTitle,
        accountNumber: w.accountNumber,
        status: w.status,
        payoutRef: w.payoutRef,
        payoutProofUrl: (w as any).payoutProofUrl || null,
        sourceWallet: (w as any).sourceWallet || 'USER_VIDEO_REWARDS',
        rejectionReason: w.rejectionReason,
        createdAt: w.createdAt,
        completedAt: w.completedAt,
        approvedByName: resolveActor(w.reviewedById),
        paidByName: w.status === 'COMPLETED' || w.status === 'PAID' ? resolveActor(w.reviewedById) : null,
      })),
      videoRewards: videoClaims.map((c) => ({
        id: c.id,
        videoId: c.videoId,
        videoTitle: c.video?.title || 'Video Campaign',
        category: c.video?.category || 'General',
        durationSeconds: c.video?.durationSeconds || 60,
        rewardAmountUSD: c.amountCents / 100,
        claimedAt: c.claimedAt,
      })),
      referrals: {
        directCount: directReferrals.length,
        qualifiedCount: qualifiedReferralsCount,
        list: directReferrals.map((r) => ({
          id: r.id,
          fullName: r.fullName,
          email: r.email,
          accountLevel: r.accountLevel,
          status: r.status,
          createdAt: r.createdAt,
          totalApprovedDepositUSD: r.depositRequests.reduce((sum, d) => sum + d.amountCents, 0) / 100,
        })),
      },
      recentLedgerEntries: (userTransactions.entries || []).map((e: any) => ({
        id: e.id,
        entryType: e.entryType,
        amountUSD: e.amountCents / 100,
        rawAmount: e.amountCents / 100,
        currency: 'USD',
        accountType: e.account?.accountType || 'USER_AVAILABLE',
        balanceAfterUSD: null,
        createdAt: e.createdAt,
        reference: e.transaction?.reference || 'SYSTEM_TX',
        transactionType: e.transaction?.transactionType || 'ADJUSTMENT',
        description: e.transaction?.description || 'Double-entry ledger transfer',
      })),
    };
  }

  // -------------------------------------------------------------
  // LIVE ACTIVITY POPUPS (PART 2 #6)
  // -------------------------------------------------------------
  static async getLivePopups(onlyActive = false) {
    const [settingsRow, items] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: 'LIVE_POPUP_SETTINGS' } }),
      prisma.liveActivityPopup.findMany({
        where: onlyActive ? { isActive: true } : {},
        orderBy: [{ orderIndex: 'asc' }, { createdAt: 'desc' }],
      }),
    ]);

    let settings = DEFAULT_LIVE_POPUP_SETTINGS;
    if (settingsRow) {
      try {
        settings = { ...DEFAULT_LIVE_POPUP_SETTINGS, ...JSON.parse(settingsRow.value) };
      } catch {}
    }

    return { settings, items };
  }

  static async createLivePopup(
    adminId: string,
    data: { userName?: string; eventType: string; amountText: string; timeText: string; isActive?: boolean }
  ) {
    const count = await prisma.liveActivityPopup.count();
    const created = await prisma.liveActivityPopup.create({
      data: {
        userName: data.userName?.trim() || null,
        eventType: data.eventType.trim(),
        amountText: data.amountText.trim(),
        timeText: data.timeText.trim(),
        isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
        orderIndex: count + 1,
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'CREATE_LIVE_POPUP',
        resourceType: 'LiveActivityPopup',
        resourceId: created.id,
        details: JSON.stringify(created),
      },
    }).catch(() => {});
    return created;
  }

  static async updateLivePopup(
    adminId: string,
    id: string,
    data: Partial<{ userName: string | null; eventType: string; amountText: string; timeText: string; isActive: boolean; orderIndex: number }>
  ) {
    const updated = await prisma.liveActivityPopup.update({
      where: { id },
      data: {
        ...(data.userName !== undefined ? { userName: data.userName ? data.userName.trim() : null } : {}),
        ...(data.eventType !== undefined ? { eventType: data.eventType.trim() } : {}),
        ...(data.amountText !== undefined ? { amountText: data.amountText.trim() } : {}),
        ...(data.timeText !== undefined ? { timeText: data.timeText.trim() } : {}),
        ...(data.isActive !== undefined ? { isActive: Boolean(data.isActive) } : {}),
        ...(data.orderIndex !== undefined ? { orderIndex: Number(data.orderIndex) } : {}),
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_LIVE_POPUP',
        resourceType: 'LiveActivityPopup',
        resourceId: id,
        details: JSON.stringify(data),
      },
    }).catch(() => {});
    return updated;
  }

  static async deleteLivePopup(adminId: string, id: string) {
    const deleted = await prisma.liveActivityPopup.delete({ where: { id } });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'DELETE_LIVE_POPUP',
        resourceType: 'LiveActivityPopup',
        resourceId: id,
        details: JSON.stringify({ eventType: deleted.eventType, amountText: deleted.amountText }),
      },
    }).catch(() => {});
    return deleted;
  }

  static async updateLivePopupSettings(
    adminId: string,
    data: Partial<{ enabled: boolean; intervalSeconds: number; durationSeconds: number }>
  ) {
    const current = (await this.getLivePopups(false)).settings;
    const merged = {
      enabled: data.enabled !== undefined ? Boolean(data.enabled) : current.enabled,
      intervalSeconds: Math.max(1, Math.min(60, Number(data.intervalSeconds ?? current.intervalSeconds) || 6)),
      durationSeconds: Math.max(2, Math.min(20, Number(data.durationSeconds ?? current.durationSeconds) || 5)),
    };
    await prisma.systemSetting.upsert({
      where: { key: 'LIVE_POPUP_SETTINGS' },
      update: { value: JSON.stringify(merged), updatedAt: new Date() },
      create: {
        key: 'LIVE_POPUP_SETTINGS',
        value: JSON.stringify(merged),
        description: 'Master toggle, interval, and display duration for member homepage live activity popups',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_LIVE_POPUP_SETTINGS',
        resourceType: 'SystemSetting',
        resourceId: 'LIVE_POPUP_SETTINGS',
        details: JSON.stringify(merged),
      },
    }).catch(() => {});
    return merged;
  }

  // -------------------------------------------------------------
  // ADMIN PROACTIVE DIRECT MESSAGING TO ANY USER (PART 6 #2)
  // -------------------------------------------------------------
  static async sendDirectMessageToUser(
    senderId: string,
    recipientId: string,
    data: { subject?: string; message: string; attachmentUrl?: string; attachmentName?: string }
  ) {
    if (!data.message || !data.message.trim()) {
      throw { statusCode: 400, code: 'MESSAGE_REQUIRED', message: 'Message text is required.' };
    }
    const [sender, recipient] = await Promise.all([
      prisma.user.findUnique({ where: { id: senderId }, select: { id: true, fullName: true, role: true } }),
      prisma.user.findUnique({ where: { id: recipientId }, select: { id: true, fullName: true, email: true } }),
    ]);
    if (!recipient) {
      throw { statusCode: 404, code: 'USER_NOT_FOUND', message: 'Recipient user not found.' };
    }

    const subject = data.subject?.trim() || 'Message from U-Ads Administration';
    const cleanMessage = data.message.trim();

    const created = await prisma.$transaction(async (tx) => {
      const dm = await tx.adminDirectMessage.create({
        data: {
          senderId,
          recipientId,
          subject,
          message: cleanMessage,
          attachmentUrl: data.attachmentUrl || null,
          attachmentName: data.attachmentName || null,
          isRead: false,
        },
        include: {
          sender: { select: { id: true, fullName: true, role: true } },
        },
      });

      // Part 12: One Admin Message = One Notification!
      // AdminDirectMessage itself is surfaced directly in the member's Notification Bell & Notifications Page
      // with unread badge and screenshot attachment — do NOT create a duplicate mirror Notification row!

      await tx.auditLog.create({
        data: {
          userId: senderId,
          action: 'ADMIN_DIRECT_MESSAGE_SENT',
          resourceType: 'AdminDirectMessage',
          resourceId: dm.id,
          details: JSON.stringify({
            recipientId,
            recipientEmail: recipient.email,
            subject,
            hasAttachment: Boolean(data.attachmentUrl),
            senderName: sender?.fullName || 'Admin',
          }),
        },
      });

      return dm;
    });

    // Item #10: Send native Web Push notification outside the app to installed PWA shortcut users (non-blocking)
    PushService.sendAdminMessagePush(recipientId, {
      title: subject,
      body: cleanMessage,
      dmId: created.id,
    }).catch(() => {});

    return created;
  }

  // Item #13: Super Admin ON/OFF control for ringing sound when Admin/Super Admin messages a user
  static async getAdminMessageRingingEnabled(): Promise<boolean> {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'ADMIN_MESSAGE_RINGING_ENABLED' } });
    if (!row) return true; // Default ON
    return row.value !== 'false' && row.value !== '0';
  }

  static async setAdminMessageRingingEnabled(adminId: string, enabled: boolean): Promise<boolean> {
    const val = enabled ? 'true' : 'false';
    await prisma.systemSetting.upsert({
      where: { key: 'ADMIN_MESSAGE_RINGING_ENABLED' },
      update: { value: val, updatedAt: new Date() },
      create: {
        key: 'ADMIN_MESSAGE_RINGING_ENABLED',
        value: val,
        description: 'Controls whether user devices play a 3-second ringing sound when Admin/Super Admin sends a direct message',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'ADMIN_MESSAGE_RINGING_UPDATED',
        resourceType: 'SystemSetting',
        resourceId: 'ADMIN_MESSAGE_RINGING_ENABLED',
        details: JSON.stringify({ enabled }),
      },
    }).catch(() => {});
    return enabled;
  }

  static async getDirectMessagesForUser(userId: string) {
    return await prisma.adminDirectMessage.findMany({
      where: { recipientId: userId },
      include: {
        sender: { select: { id: true, fullName: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  static async markDirectMessageRead(userId: string, messageId: string) {
    return await prisma.adminDirectMessage.updateMany({
      where: { id: messageId, recipientId: userId },
      data: { isRead: true },
    });
  }

  // Part 2 #3: Super Admin Default Theme ('orange' | 'green')
  static async getDefaultTheme(): Promise<'orange' | 'green'> {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'DEFAULT_THEME' } });
    return row?.value === 'green' ? 'green' : 'orange';
  }

  static async updateDefaultTheme(adminId: string, theme: 'orange' | 'green') {
    const normalized: 'orange' | 'green' = theme === 'green' ? 'green' : 'orange';
    await prisma.systemSetting.upsert({
      where: { key: 'DEFAULT_THEME' },
      update: { value: normalized, updatedAt: new Date() },
      create: {
        key: 'DEFAULT_THEME',
        value: normalized,
        description: 'Platform default color theme for new & pre-login visitors (orange or green)',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_DEFAULT_THEME',
        resourceType: 'SystemSetting',
        resourceId: 'DEFAULT_THEME',
        details: JSON.stringify({ defaultTheme: normalized }),
      },
    }).catch(() => {});
    return { defaultTheme: normalized };
  }

  // Item #3 & #12: Automatic Welcome Bonus for All New Users (Credit Balance OR Withdrawable Bonus Balance)
  static async getNewUserAutoCredit() {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'NEW_USER_AUTO_CREDIT' } });
    if (!row) return DEFAULT_NEW_USER_AUTO_CREDIT;
    try {
      const parsed = JSON.parse(row.value);
      return {
        ...DEFAULT_NEW_USER_AUTO_CREDIT,
        ...parsed,
        walletType: String(parsed?.walletType || 'CREDIT').toUpperCase() === 'BONUS' ? 'BONUS' : 'CREDIT',
      };
    } catch {
      return DEFAULT_NEW_USER_AUTO_CREDIT;
    }
  }

  static async updateNewUserAutoCredit(
    adminId: string,
    data: { enabled?: boolean; amountUSD?: number; walletType?: 'CREDIT' | 'BONUS' }
  ) {
    const current = await this.getNewUserAutoCredit();
    const merged = {
      enabled: data.enabled !== undefined ? Boolean(data.enabled) : current.enabled,
      amountUSD: Math.max(0, Number(data.amountUSD ?? current.amountUSD) || 0),
      walletType:
        data.walletType !== undefined
          ? String(data.walletType).toUpperCase() === 'BONUS'
            ? 'BONUS'
            : 'CREDIT'
          : current.walletType || 'CREDIT',
    };
    await prisma.systemSetting.upsert({
      where: { key: 'NEW_USER_AUTO_CREDIT' },
      update: { value: JSON.stringify(merged), updatedAt: new Date() },
      create: {
        key: 'NEW_USER_AUTO_CREDIT',
        value: JSON.stringify(merged),
        description: 'Automatic Welcome Bonus granted to every new user (Credit Balance or Withdrawable Bonus)',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_NEW_USER_AUTO_CREDIT',
        resourceType: 'SystemSetting',
        resourceId: 'NEW_USER_AUTO_CREDIT',
        details: JSON.stringify(merged),
      },
    }).catch(() => {});
    return merged;
  }

  // Item #5: Super Admin Broadcast Direct Inbox Message to ALL active Users (heading, description, optional image + Push Notification)
  static async broadcastDirectMessageToAllUsers(
    senderId: string,
    data: { subject?: string; message: string; attachmentUrl?: string; attachmentName?: string }
  ) {
    if (!data.message || !data.message.trim()) {
      throw { statusCode: 400, code: 'MESSAGE_REQUIRED', message: 'Message text is required.' };
    }
    const subject = data.subject?.trim() || 'Announcement from u-ads.com Administration';
    const body = data.message.trim();
    const members = await prisma.user.findMany({
      where: { role: 'USER', status: 'ACTIVE' },
      select: { id: true },
    });

    if (members.length === 0) {
      return { sentCount: 0 };
    }

    const attachmentUrl = data.attachmentUrl || null;
    const attachmentName = data.attachmentName || null;

    await prisma.adminDirectMessage.createMany({
      data: members.map((m) => ({
        senderId,
        recipientId: m.id,
        subject,
        message: body,
        attachmentUrl,
        attachmentName,
        isRead: false,
      })),
    });

    await prisma.notification.createMany({
      data: members.map((m) => ({
        userId: m.id,
        title: `📩 ${subject}`,
        message: body.slice(0, 180),
        type: 'INFO',
      })),
    }).catch(() => {});

    // Fire Web Push notifications asynchronously so broadcast returns immediately
    import('./push.service.js')
      .then(({ PushService }) => {
        for (const m of members) {
          PushService.sendAdminMessagePush(m.id, {
            title: subject,
            body: body.slice(0, 140),
            dmId: `broadcast-${Date.now()}`,
          }).catch(() => {});
        }
      })
      .catch(() => {});

    await prisma.auditLog.create({
      data: {
        userId: senderId,
        action: 'BROADCAST_DIRECT_MESSAGE_ALL_USERS',
        resourceType: 'AdminDirectMessage',
        resourceId: 'ALL_USERS',
        details: JSON.stringify({ subject, sentCount: members.length, hasImage: Boolean(attachmentUrl) }),
      },
    }).catch(() => {});

    return { sentCount: members.length };
  }

  // Item #11: Per-Admin Granular Permissions (Super Admin assigns individual permissions to each Admin)
  static DEFAULT_ADMIN_PERMISSIONS = {
    deposits: true,
    withdrawals: true,
    filtersHistory: true,
    depositChannels: false,
    withdrawChannels: false,
    promoPopups: false,
    users: true,
    support: true,
  };

  static async getAllAdminPermissionsMap(): Promise<Record<string, any>> {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'ADMIN_PERMISSIONS' } });
    if (!row?.value) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static async getAdminPermissions(adminUserId: string) {
    const map = await this.getAllAdminPermissionsMap();
    const saved = map[adminUserId] || {};
    return { ...this.DEFAULT_ADMIN_PERMISSIONS, ...saved };
  }

  static async updateAdminPermissions(superAdminId: string, adminUserId: string, perms: Record<string, boolean>) {
    const map = await this.getAllAdminPermissionsMap();
    const merged = {
      ...this.DEFAULT_ADMIN_PERMISSIONS,
      ...(map[adminUserId] || {}),
    };
    for (const key of Object.keys(this.DEFAULT_ADMIN_PERMISSIONS) as Array<keyof typeof this.DEFAULT_ADMIN_PERMISSIONS>) {
      if (perms[key] !== undefined) {
        (merged as any)[key] = Boolean(perms[key]);
      }
    }
    map[adminUserId] = merged;

    await prisma.systemSetting.upsert({
      where: { key: 'ADMIN_PERMISSIONS' },
      update: { value: JSON.stringify(map), updatedAt: new Date() },
      create: {
        key: 'ADMIN_PERMISSIONS',
        value: JSON.stringify(map),
        description: 'Individual per-Admin granular permissions assigned by Super Admin',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: superAdminId,
        action: 'UPDATE_ADMIN_PERMISSIONS',
        resourceType: 'User',
        resourceId: adminUserId,
        details: JSON.stringify({ targetAdminId: adminUserId, permissions: merged }),
      },
    }).catch(() => {});

    return merged;
  }

  // Item #28: Automatic Chat Removal Retention Settings (Member 24h / Admin 7d)
  static async getChatRetentionSettings() {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'CHAT_RETENTION_SETTINGS' } });
    if (!row) return DEFAULT_CHAT_RETENTION;
    try {
      return { ...DEFAULT_CHAT_RETENTION, ...JSON.parse(row.value) };
    } catch {
      return DEFAULT_CHAT_RETENTION;
    }
  }

  static async updateChatRetentionSettings(
    adminId: string,
    data: { memberRetentionHours?: number; adminRetentionDays?: number }
  ) {
    const current = await this.getChatRetentionSettings();
    const merged = {
      memberRetentionHours: Math.max(1, Math.min(720, Math.round(Number(data.memberRetentionHours ?? current.memberRetentionHours) || 24))),
      adminRetentionDays: Math.max(1, Math.min(365, Math.round(Number(data.adminRetentionDays ?? current.adminRetentionDays) || 7))),
    };
    await prisma.systemSetting.upsert({
      where: { key: 'CHAT_RETENTION_SETTINGS' },
      update: { value: JSON.stringify(merged), updatedAt: new Date() },
      create: {
        key: 'CHAT_RETENTION_SETTINGS',
        value: JSON.stringify(merged),
        description: 'Automatic chat expiry hours for members and days for admins (Item #28)',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_CHAT_RETENTION',
        resourceType: 'SystemSetting',
        resourceId: 'CHAT_RETENTION_SETTINGS',
        details: JSON.stringify(merged),
      },
    }).catch(() => {});
    return merged;
  }

  // Item #32: Configurable Community Buttons (2-5 buttons on member home page)
  static async getCommunityButtons(onlyVisible = false) {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'COMMUNITY_BUTTONS' } });
    let list: any[] = DEFAULT_COMMUNITY_BUTTONS;
    if (row) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) list = parsed;
      } catch {}
    }
    if (onlyVisible) {
      return list.filter((b) => Boolean(b.enabled) && typeof b.url === 'string' && b.url.trim().length > 0);
    }
    return list;
  }

  static async updateCommunityButtons(
    adminId: string,
    buttons: Array<{ id?: string; name: string; url: string; icon?: string; enabled: boolean }>
  ) {
    const sanitized = (Array.isArray(buttons) ? buttons : []).slice(0, 5).map((b, i) => ({
      id: b.id || `community-${i + 1}`,
      name: (b.name || `Community ${i + 1}`).trim(),
      url: (b.url || '').trim(),
      icon: (b.icon || 'globe').trim().toLowerCase(),
      enabled: Boolean(b.enabled),
    }));
    await prisma.systemSetting.upsert({
      where: { key: 'COMMUNITY_BUTTONS' },
      update: { value: JSON.stringify(sanitized), updatedAt: new Date() },
      create: {
        key: 'COMMUNITY_BUTTONS',
        value: JSON.stringify(sanitized),
        description: 'Configurable community buttons shown on member home page (Item #32)',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_COMMUNITY_BUTTONS',
        resourceType: 'SystemSetting',
        resourceId: 'COMMUNITY_BUTTONS',
        details: JSON.stringify({ count: sanitized.length }),
      },
    }).catch(() => {});
    return sanitized;
  }

  // Item #29: Support AI Bot Knowledge Base CRUD
  static async getBotKnowledge() {
    return await prisma.supportBotKnowledge.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  static async createBotKnowledge(
    adminId: string,
    data: { title: string; keywords: string; answer: string; isActive?: boolean }
  ) {
    if (!data.title?.trim() || !data.answer?.trim()) {
      throw { statusCode: 400, code: 'INVALID_INPUT', message: 'Title and answer are required.' };
    }
    return await prisma.supportBotKnowledge.create({
      data: {
        title: data.title.trim(),
        keywords: (data.keywords || data.title).trim(),
        answer: data.answer.trim(),
        isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
        createdById: adminId,
      },
    });
  }

  static async updateBotKnowledge(
    id: string,
    data: Partial<{ title: string; keywords: string; answer: string; isActive: boolean }>
  ) {
    return await prisma.supportBotKnowledge.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.keywords !== undefined ? { keywords: data.keywords.trim() } : {}),
        ...(data.answer !== undefined ? { answer: data.answer.trim() } : {}),
        ...(data.isActive !== undefined ? { isActive: Boolean(data.isActive) } : {}),
      },
    });
  }

  static async deleteBotKnowledge(id: string) {
    return await prisma.supportBotKnowledge.delete({ where: { id } });
  }

  // Item #30: Dedicated Customer Questions List (questions only + username)
  static async getCustomerQuestions(search?: string, limit = 150) {
    const where: any = {};
    if (search && search.trim()) {
      where.OR = [
        { question: { contains: search.trim() } },
        { username: { contains: search.trim() } },
        { userEmail: { contains: search.trim() } },
      ];
    }
    return await prisma.customerQuestion.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  // Item #5: Bulk Delete Screenshots (ALL users OR specific user — Deposit & Withdrawal proofs ONLY, zero impact on records/balances!)
  static async bulkDeleteScreenshots(
    adminId: string,
    opts: { scope: 'ALL' | 'USER'; userId?: string; target?: 'BOTH' | 'DEPOSIT' | 'WITHDRAWAL' }
  ) {
    const target = opts.target || 'BOTH';
    const userFilter = opts.scope === 'USER' && opts.userId ? { userId: opts.userId } : {};

    let depositsCleared = 0;
    let withdrawalsCleared = 0;

    if (target === 'BOTH' || target === 'DEPOSIT') {
      const res = await prisma.depositRequest.updateMany({
        where: { ...userFilter, proofImageUrl: { not: null } },
        data: { proofImageUrl: null },
      });
      depositsCleared = res.count;
    }

    if (target === 'BOTH' || target === 'WITHDRAWAL') {
      const res = await prisma.withdrawalRequest.updateMany({
        where: { ...userFilter, payoutProofUrl: { not: null } },
        data: { payoutProofUrl: null },
      });
      withdrawalsCleared = res.count;
    }

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'BULK_DELETE_SCREENSHOTS',
        resourceType: 'Screenshots',
        resourceId: opts.userId || 'ALL_USERS',
        details: JSON.stringify({
          scope: opts.scope,
          targetUserId: opts.userId || null,
          target,
          depositsCleared,
          withdrawalsCleared,
        }),
      },
    });

    return { depositsCleared, withdrawalsCleared };
  }

  // Super Admin Delete All Deposit History (or for specific user) — NEVER touches User accounts, Wallets, Ledger, or Packages!
  static async deleteDepositHistory(adminId: string, userId?: string) {
    const where = userId ? { userId } : {};
    const deleted = await prisma.depositRequest.deleteMany({ where });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'DELETE_DEPOSIT_HISTORY',
        resourceType: 'DepositRequest',
        resourceId: userId || 'ALL_DEPOSITS',
        details: JSON.stringify({
          targetUserId: userId || null,
          deletedCount: deleted.count,
        }),
      },
    });

    return { deletedCount: deleted.count };
  }

  // Item #9: Promotional Popups (Up to 3 image popups with optional Deposit/Packages CTA button, shown once per login/signup session)
  static async getPromoPopups(onlyActive = false) {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'PROMO_POPUPS' } });
    let items: any[] = [];
    if (row) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) items = parsed;
      } catch {}
    }
    if (onlyActive) {
      return items.filter((p) => p && p.enabled !== false && p.imageUrl && String(p.imageUrl).trim().length > 0).slice(0, 3);
    }
    return items.slice(0, 3);
  }

  static async savePromoPopups(adminId: string, rawItems: any[]) {
    const clean = (Array.isArray(rawItems) ? rawItems : [])
      .slice(0, 3)
      .map((p, idx) => ({
        id: String(p.id || `promo-${Date.now()}-${idx}`),
        title: String(p.title || '').trim(),
        imageUrl: String(p.imageUrl || '').trim(),
        buttonText: String(p.buttonText || '').trim(),
        targetPage: ['DEPOSIT', 'PACKAGES', 'NONE'].includes(String(p.targetPage || '').toUpperCase())
          ? String(p.targetPage).toUpperCase()
          : 'NONE',
        enabled: p.enabled !== false,
      }));

    await prisma.systemSetting.upsert({
      where: { key: 'PROMO_POPUPS' },
      update: { value: JSON.stringify(clean), updatedAt: new Date() },
      create: {
        key: 'PROMO_POPUPS',
        value: JSON.stringify(clean),
        description: 'Up to 3 Promotional Popups shown on member login/signup',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_PROMO_POPUPS',
        resourceType: 'SystemSetting',
        resourceId: 'PROMO_POPUPS',
        details: JSON.stringify({ count: clean.length }),
      },
    });

    return clean;
  }

  // Separate W.D Payment Channels (Independent from Deposit Channels — logo, country, currency, exchangeRate, active toggle)
  static async getWithdrawChannels(onlyActive = false) {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'WITHDRAW_PAYMENT_CHANNELS' } });
    let channels: any[] = [];
    if (row) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) channels = parsed;
      } catch {}
    }
    if (onlyActive) {
      return channels.filter((c) => c && c.isActive !== false);
    }
    return channels;
  }

  static async saveWithdrawChannels(adminId: string, rawChannels: any[]) {
    const clean = (Array.isArray(rawChannels) ? rawChannels : []).map((c, idx) => ({
      id: String(c.id || `wdch-${Date.now()}-${idx}`),
      name: String(c.name || '').trim() || `Withdraw Channel ${idx + 1}`,
      country: String(c.country || 'International (USD)').trim(),
      currency: String(c.currency || 'USD').trim().toUpperCase(),
      exchangeRate: Math.max(0.0001, Number(c.exchangeRate) || 1),
      payoutMethod: ['CRYPTO_USDT', 'BINANCE', 'LOCAL_BANK', 'USD_BANK_WIRE'].includes(String(c.payoutMethod || '').toUpperCase())
        ? String(c.payoutMethod).toUpperCase()
        : String(c.currency || 'USD').toUpperCase() === 'USD'
        ? 'CRYPTO_USDT'
        : 'LOCAL_BANK',
      accountLabel: String(c.accountLabel || 'Account Number / IBAN / Wallet Address').trim(),
      iconUrl: String(c.iconUrl || '').trim(),
      instructions: String(c.instructions || '').trim(),
      isActive: c.isActive !== false,
    }));

    await prisma.systemSetting.upsert({
      where: { key: 'WITHDRAW_PAYMENT_CHANNELS' },
      update: { value: JSON.stringify(clean), updatedAt: new Date() },
      create: {
        key: 'WITHDRAW_PAYMENT_CHANNELS',
        value: JSON.stringify(clean),
        description: 'Dedicated Withdrawal Payment Channels configured by Super Admin',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_WITHDRAW_CHANNELS',
        resourceType: 'SystemSetting',
        resourceId: 'WITHDRAW_PAYMENT_CHANNELS',
        details: JSON.stringify({ count: clean.length }),
      },
    });

    return clean;
  }
}
