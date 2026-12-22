import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma.js';
import { env } from '../config/env.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { AccountLevelService } from './accountLevel.service.js';
import { DEFAULT_REFERRAL_CONFIG } from './bootstrap.service.js';
import { AccountType, Currency, EntryType, LedgerTransactionType } from '../types/index.js';

export class ReferralService {
  static async getReferralConfig() {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'REFERRAL_CONFIG' } });
    if (!row) return DEFAULT_REFERRAL_CONFIG;
    try {
      return { ...DEFAULT_REFERRAL_CONFIG, ...JSON.parse(row.value) };
    } catch {
      return DEFAULT_REFERRAL_CONFIG;
    }
  }

  static async updateReferralConfig(adminId: string, config: any) {
    const merged = { ...(await this.getReferralConfig()), ...config };
    await prisma.systemSetting.upsert({
      where: { key: 'REFERRAL_CONFIG' },
      update: { value: JSON.stringify(merged), updatedAt: new Date() },
      create: {
        key: 'REFERRAL_CONFIG',
        value: JSON.stringify(merged),
        description: 'Configurable referral rank ranges, position commission rates, milestones, and minimum qualifying transaction USD',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_REFERRAL_CONFIG',
        resourceType: 'SystemSetting',
        resourceId: 'REFERRAL_CONFIG',
        details: JSON.stringify(merged),
      },
    });

    return merged;
  }

  static resolvePositionRate(position: number, config: any): number {
    const rates = config?.commissionRates || DEFAULT_REFERRAL_CONFIG.commissionRates;
    if (position <= 1) return Number(rates.pos1 ?? 5);
    if (position === 2) return Number(rates.pos2 ?? 7);
    if (position === 3) return Number(rates.pos3 ?? 10);
    if (position === 4) return Number(rates.pos4 ?? 12);
    if (position === 5) return Number(rates.pos5 ?? 15);
    if (position <= 10) return Number(rates.range6to10 ?? 15);
    if (position <= 100) return Number(rates.range11to100 ?? 15);
    if (position <= 500) return Number(rates.range101to500 ?? 15);
    return Number(rates.range501Plus ?? 15);
  }

  /**
   * Part 3 & Part 4: Qualifies referral on first qualifying package purchase, evaluates rank milestones,
   * and (if `firstTransactionEnabled` is ON) pays the one-time First-Transaction Commission using the
   * EXACT same chronological position rate table as Daily Commissions (never swapped, never wrong %).
   */
  static async markReferralQualifiedOnPurchase(
    sourceUserId: string,
    netRevenueCents: number,
    tx: Prisma.TransactionClient,
    revenueEventId?: string,
    fundingInfo?: {
      ownFundsCents?: number;
      adminFundedCents?: number;
      purchaseNumber?: number;
    }
  ) {
    const config = await this.getReferralConfig();
    const minQualifyingCents = Math.round((config.minQualifyingUSD || 20) * 100);
    if (netRevenueCents < minQualifyingCents) {
      return null;
    }

    const sourceUser = await tx.user.findUnique({
      where: { id: sourceUserId },
      include: { referredBy: true },
    });

    if (!sourceUser || !sourceUser.referredById || !sourceUser.referredBy) {
      return null;
    }

    const beneficiary = sourceUser.referredBy;
    if (beneficiary.id === sourceUserId) {
      return null;
    }

    // Item #8: Purchases paid with admin-given Credit/Bonus money earn NO referral commission!
    const commissionBaseCents =
      fundingInfo && typeof fundingInfo.ownFundsCents === 'number'
        ? Math.max(0, fundingInfo.ownFundsCents)
        : netRevenueCents;
    const isFullyAdminFunded =
      Boolean(fundingInfo && typeof fundingInfo.adminFundedCents === 'number' && fundingInfo.adminFundedCents > 0) &&
      commissionBaseCents <= 0;

    if (isFullyAdminFunded) {
      return { qualified: false, reason: 'ADMIN_FUNDED_NO_COMMISSION', beneficiaryId: beneficiary.id, commission: null };
    }

    const purchaseNumber = fundingInfo?.purchaseNumber ?? 1;
    const newlyQualified = !sourceUser.isQualifiedReferral;
    if (newlyQualified) {
      await tx.user.update({
        where: { id: sourceUserId },
        data: { isQualifiedReferral: true },
      });
    }

    // Check global referral bonus toggle + independent firstTransactionEnabled toggle
    let globalRefEnabled = env.ENABLE_REFERRAL_COMMISSIONS;
    const bonusSetting = await tx.systemSetting.findUnique({ where: { key: 'BONUS_SETTINGS' } });
    if (bonusSetting) {
      try {
        const parsed = JSON.parse(bonusSetting.value);
        if (parsed?.referralBonus?.enabled === false) globalRefEnabled = false;
      } catch { }
    }

    const tierCfg = config.purchaseTierCommissions || {
      first: { enabled: true, ratePercent: 10 },
      second: { enabled: false, ratePercent: 5 },
      third: { enabled: false, ratePercent: 3 },
    };

    // Unified 1st Purchase ON/OFF switch (same clean rule as 2nd & 3rd purchase!)
    const firstTxEnabled =
      tierCfg?.first?.enabled !== undefined
        ? tierCfg.first.enabled !== false
        : config.firstTransactionEnabled !== false;
    let firstTxCommission: any = null;

    // Compute chronological referral position & Total Referral Limit ONCE so 1st, 2nd & 3rd purchases ALL obey the EXACT same cap!
    const maxLimit = Number(config.maxCommissionReferrals ?? 0);
    const allQualifiedRefs = await tx.user.findMany({
      where: {
        referredById: beneficiary.id,
        OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const idx = allQualifiedRefs.findIndex((r) => r.id === sourceUserId);
    const directPosition = idx >= 0 ? idx + 1 : allQualifiedRefs.length + 1;
    const directAllowedByCap = maxLimit <= 0 || directPosition <= maxLimit;

    // Item #1 + #45: Sponsor commission on 2nd & 3rd package purchases (DIRECT sponsor ONLY + consistent Total Referral Limit!)
    if (globalRefEnabled && (purchaseNumber === 2 || purchaseNumber === 3) && commissionBaseCents > 0) {
      const tierRule = purchaseNumber === 2 ? tierCfg.second : tierCfg.third;
      const tierRate = Number(tierRule?.ratePercent ?? 0);
      if (tierRule?.enabled === true && tierRate > 0 && beneficiary.status === 'ACTIVE') {
        const commType = purchaseNumber === 2 ? 'SECOND_PURCHASE' : 'THIRD_PURCHASE';
        const alreadyPaidTier = await tx.referralCommission.count({
          where: { beneficiaryId: beneficiary.id, sourceUserId, commissionType: commType },
        });
        if (alreadyPaidTier === 0) {
          if (!directAllowedByCap) {
            await tx.referralCommission.create({
              data: {
                beneficiaryId: beneficiary.id,
                sourceUserId,
                revenueEventId: revenueEventId || null,
                commissionType: commType,
                cycleKey: null,
                sourceEarningsCents: commissionBaseCents,
                positionNumber: directPosition,
                depthLevel: 1,
                commissionCents: 0,
                currency: 'USD',
                ratePercent: 0,
                status: 'LIMIT_REACHED',
                ledgerTxId: null,
              },
            });
          } else {
            const commissionCents = Math.round((commissionBaseCents * tierRate) / 100);
            if (commissionCents > 0) {
              const beneficiaryAccount = await LedgerService.getOrCreateAccount(
                tx,
                AccountType.USER_REFERRAL,
                Currency.USD,
                beneficiary.id
              );
              const sysExpenseAccount = await LedgerService.getOrCreateAccount(
                tx,
                AccountType.SYSTEM_EXPENSE_REFERRALS,
                Currency.USD,
                null
              );
              const ref = `REF-P${purchaseNumber}-${beneficiary.id.slice(0, 6)}-${sourceUserId.slice(0, 6)}-${Date.now()}`;
              const ordinal = purchaseNumber === 2 ? '2nd' : '3rd';
              const ledgerTx = await LedgerService.postTransaction(
                {
                  reference: ref,
                  transactionType: LedgerTransactionType.REFERRAL_COMMISSION,
                  currency: Currency.USD,
                  description: `${ordinal} Package Purchase Commission (${tierRate}%) on ${sourceUser.fullName}'s package`,
                  entries: [
                    { accountId: sysExpenseAccount.id, entryType: EntryType.DEBIT, amountCents: commissionCents },
                    { accountId: beneficiaryAccount.id, entryType: EntryType.CREDIT, amountCents: commissionCents },
                  ],
                },
                tx
              );
              firstTxCommission = await tx.referralCommission.create({
                data: {
                  beneficiaryId: beneficiary.id,
                  sourceUserId,
                  revenueEventId: revenueEventId || null,
                  commissionType: commType,
                  cycleKey: null,
                  sourceEarningsCents: commissionBaseCents,
                  positionNumber: directPosition,
                  depthLevel: 1,
                  commissionCents,
                  currency: 'USD',
                  ratePercent: tierRate,
                  status: 'CREDITED',
                  ledgerTxId: ledgerTx.id,
                },
              });
              await tx.notification.create({
                data: {
                  userId: beneficiary.id,
                  title: `${ordinal} Purchase Referral Commission Credited`,
                  message: `${sourceUser.fullName} purchased another package! +$${(commissionCents / 100).toFixed(2)} USD (${tierRate}%) credited to My Earnings.`,
                  type: 'SUCCESS',
                },
              });
            }
          }
        }
      }
      await this.checkAndAwardMilestones(beneficiary.id, Currency.USD, tx, config);
      return { qualified: true, beneficiaryId: beneficiary.id, commission: firstTxCommission };
    }

    if (globalRefEnabled && firstTxEnabled && commissionBaseCents > 0) {
      // Strictly one-time per referred user
      const priorFirstTx = await tx.referralCommission.count({
        where: {
          sourceUserId,
          commissionType: { in: ['FIRST_TRANSACTION', 'PACKAGE_PURCHASE'] },
        },
      });

      if (priorFirstTx === 0) {
        const useDepthMode = Boolean(config.depthCommissionEnabled);

        const maxDepth = useDepthMode
          ? Math.min(5, Math.max(1, Number(config.depthLevels ?? 3)))
          : 1;
        const depthRates: number[] = Array.isArray(config.depthRates)
          ? config.depthRates.map((x: any) => Number(x) || 0)
          : [20, 5, 2];

        const explicitFirstRate =
          tierCfg?.first?.ratePercent !== null &&
            tierCfg?.first?.ratePercent !== undefined &&
            String(tierCfg.first.ratePercent).trim() !== '' &&
            Number.isFinite(Number(tierCfg.first.ratePercent))
            ? Math.max(0, Number(tierCfg.first.ratePercent))
            : null;

        const visitedIds = new Set<string>([sourceUserId]);
        let currentUplineId: string | null = beneficiary.id;

        for (let depth = 1; depth <= maxDepth && currentUplineId; depth++) {
          if (visitedIds.has(currentUplineId)) break;
          visitedIds.add(currentUplineId);

          const uplineUser: { id: string; fullName: string; referredById: string | null; status: string } | null =
            await tx.user.findUnique({
              where: { id: currentUplineId },
              select: { id: true, fullName: true, referredById: true, status: true },
            });
          if (!uplineUser) break;
          const nextUplineId: string | null = uplineUser.referredById;

          const allowedByCap = depth > 1 || maxLimit <= 0 || directPosition <= maxLimit;
          // Item #1: 1st Purchase custom % from "1st Package Purchase" ALWAYS applies to direct sponsor (depth 1), never overridden by depth/position table!
          const ratePercent =
            depth === 1 && explicitFirstRate !== null
              ? explicitFirstRate
              : useDepthMode
                ? Number(depthRates[depth - 1] ?? 0)
                : this.resolvePositionRate(directPosition, config);

          // Item #10: Record $0 — limit reached in Commission History when capped by Total Referral Limit!
          if (depth === 1 && !allowedByCap) {
            await tx.referralCommission.create({
              data: {
                beneficiaryId: uplineUser.id,
                sourceUserId,
                revenueEventId: revenueEventId || null,
                commissionType: 'FIRST_TRANSACTION',
                cycleKey: null,
                sourceEarningsCents: commissionBaseCents,
                positionNumber: directPosition,
                depthLevel: 1,
                commissionCents: 0,
                currency: 'USD',
                ratePercent: 0,
                status: 'LIMIT_REACHED',
                ledgerTxId: null,
              },
            });
          } else if (uplineUser.status === 'ACTIVE' && allowedByCap && ratePercent > 0) {
            const commissionCents = Math.round((commissionBaseCents * ratePercent) / 100);
            if (commissionCents > 0) {
              const beneficiaryAccount = await LedgerService.getOrCreateAccount(
                tx,
                AccountType.USER_REFERRAL,
                Currency.USD,
                uplineUser.id
              );
              const sysExpenseAccount = await LedgerService.getOrCreateAccount(
                tx,
                AccountType.SYSTEM_EXPENSE_REFERRALS,
                Currency.USD,
                null
              );
              const ref = `REF-FIRST-L${depth}-${uplineUser.id.slice(0, 6)}-${sourceUserId.slice(0, 6)}-${Date.now()}`;
              const labelPrefix = useDepthMode
                ? `Level ${depth} Referral Commission`
                : `Position #${directPosition} First-Transaction Commission`;

              const ledgerTx = await LedgerService.postTransaction(
                {
                  reference: ref,
                  transactionType: LedgerTransactionType.REFERRAL_COMMISSION,
                  currency: Currency.USD,
                  description: `${labelPrefix} (${ratePercent}%) on ${sourceUser.fullName}'s first qualifying package`,
                  entries: [
                    { accountId: sysExpenseAccount.id, entryType: EntryType.DEBIT, amountCents: commissionCents },
                    { accountId: beneficiaryAccount.id, entryType: EntryType.CREDIT, amountCents: commissionCents },
                  ],
                },
                tx
              );
              const createdComm = await tx.referralCommission.create({
                data: {
                  beneficiaryId: uplineUser.id,
                  sourceUserId,
                  revenueEventId: revenueEventId || null,
                  commissionType: 'FIRST_TRANSACTION',
                  cycleKey: null,
                  sourceEarningsCents: commissionBaseCents,
                  positionNumber: depth === 1 ? directPosition : null,
                  depthLevel: depth,
                  commissionCents,
                  currency: 'USD',
                  ratePercent,
                  status: 'CREDITED',
                  ledgerTxId: ledgerTx.id,
                },
              });
              if (depth === 1) firstTxCommission = createdComm;

              await tx.notification.create({
                data: {
                  userId: uplineUser.id,
                  title:
                    depth === 1
                      ? 'Referral Qualified & Commission Credited'
                      : `Level ${depth} Referral Commission Credited`,
                  message: `${sourceUser.fullName} activated a qualifying package! +$${(commissionCents / 100).toFixed(2)} USD (${ratePercent}%${useDepthMode ? ` — Level ${depth}` : ` — Position #${directPosition}`
                    }) credited to My Earnings.`,
                  type: 'SUCCESS',
                },
              });
            }
          }

          currentUplineId = nextUplineId;
        }
      }
    } else if (newlyQualified) {
      await tx.notification.create({
        data: {
          userId: beneficiary.id,
          title: 'Referral Qualified',
          message: `${sourceUser.fullName} activated a qualifying package and joined your qualified network!`,
          type: 'SUCCESS',
        },
      });
    }

    await this.checkAndAwardMilestones(beneficiary.id, Currency.USD, tx, config);
    return { qualified: true, beneficiaryId: beneficiary.id, commission: firstTxCommission };
  }

  /**
   * Instant Sponsor Video-Reward Commission (Retest Item #2):
   * Whenever a member earns a video reward, immediately credit their direct sponsor's
   * USER_REFERRAL balance — never held back until 8:00 PM!
   * Strictly idempotent per claimId (`INSTANT-<claimId>`).
   */
  static async creditInstantVideoRewardCommission(
    sourceUserId: string,
    videoRewardCents: number,
    claimId: string,
    videoTitle?: string
  ) {
    if (!env.ENABLE_REFERRAL_COMMISSIONS || !Number.isFinite(videoRewardCents) || videoRewardCents <= 0) {
      return null;
    }

    const bonusSetting = await prisma.systemSetting.findUnique({ where: { key: 'BONUS_SETTINGS' } });
    if (bonusSetting) {
      try {
        const parsed = JSON.parse(bonusSetting.value);
        if (parsed?.referralBonus?.enabled === false) {
          return null;
        }
      } catch { }
    }

    const config = await this.getReferralConfig();
    const dailyFlatRaw = config.dailyDirectRatePercent;
    const hasDailyFlat = dailyFlatRaw !== null && dailyFlatRaw !== undefined && String(dailyFlatRaw).trim() !== '';
    const dailyFlatRate = hasDailyFlat ? Number(dailyFlatRaw) : null;
    if (config.dailyCommissionEnabled === false || (dailyFlatRate !== null && dailyFlatRate <= 0)) {
      return null;
    }

    const sourceUser = await prisma.user.findUnique({
      where: { id: sourceUserId },
      select: {
        id: true,
        fullName: true,
        referredById: true,
        isQualifiedReferral: true,
        referredBy: {
          select: { id: true, status: true },
        },
        packagePurchases: {
          where: { status: 'ACTIVE' },
          select: { id: true, paidFromOwnFundsCents: true, paidFromAdminCreditCents: true },
        },
      },
    });

    if (
      !sourceUser ||
      !sourceUser.referredById ||
      !sourceUser.referredBy ||
      sourceUser.referredBy.id === sourceUserId ||
      sourceUser.referredBy.status !== 'ACTIVE'
    ) {
      return null;
    }

    // Item #8: Referrals whose ONLY purchase was 100% admin-funded do NOT earn commission for sponsor
    const isOwnFunded =
      sourceUser.isQualifiedReferral ||
      (sourceUser.packagePurchases || []).some(
        (p) => !(p.paidFromAdminCreditCents > 0 && p.paidFromOwnFundsCents === 0)
      );
    if (!isOwnFunded) {
      return null;
    }

    const sponsorId = sourceUser.referredBy.id;
    const allSponsorRefs = await prisma.user.findMany({
      where: {
        referredById: sponsorId,
        OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const idx = allSponsorRefs.findIndex((r) => r.id === sourceUserId);
    const position = idx >= 0 ? idx + 1 : allSponsorRefs.length + 1;

    const maxLimit = Number(config.maxCommissionReferrals ?? 0);
    if (maxLimit > 0 && position > maxLimit) {
      return null;
    }

    const ratePercent =
      dailyFlatRate !== null && dailyFlatRate > 0
        ? dailyFlatRate
        : this.resolvePositionRate(position, config);
    if (!Number.isFinite(ratePercent) || ratePercent <= 0) {
      return null;
    }

    const commissionCents = Math.max(1, Math.round((videoRewardCents * ratePercent) / 100));
    const instantKey = `INSTANT-${claimId}`;

    // Strictly idempotent per claimId
    const existing = await prisma.referralCommission.findFirst({
      where: {
        beneficiaryId: sponsorId,
        sourceUserId,
        cycleKey: instantKey,
      },
    });
    if (existing) {
      return existing;
    }

    return await prisma.$transaction(async (tx) => {
      const beneficiaryAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.USER_REFERRAL,
        Currency.USD,
        sponsorId
      );
      const sysExpenseAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.SYSTEM_EXPENSE_REFERRALS,
        Currency.USD,
        null
      );

      const ref = `REF-VID-${claimId.slice(0, 14)}`;
      const ledgerTx = await LedgerService.postTransaction(
        {
          reference: ref,
          transactionType: LedgerTransactionType.REFERRAL_COMMISSION,
          currency: Currency.USD,
          description: `Video Reward Commission (${ratePercent}%) on ${sourceUser.fullName}'s $${(videoRewardCents / 100).toFixed(2)} ad reward${videoTitle ? ` (${videoTitle})` : ''}`,
          entries: [
            {
              accountId: sysExpenseAccount.id,
              entryType: EntryType.DEBIT,
              amountCents: commissionCents,
            },
            {
              accountId: beneficiaryAccount.id,
              entryType: EntryType.CREDIT,
              amountCents: commissionCents,
            },
          ],
        },
        tx
      );

      const created = await tx.referralCommission.create({
        data: {
          beneficiaryId: sponsorId,
          sourceUserId,
          revenueEventId: null,
          commissionType: 'VIDEO_REWARD_COMMISSION',
          cycleKey: instantKey,
          sourceEarningsCents: videoRewardCents,
          positionNumber: position,
          depthLevel: 1,
          commissionCents,
          currency: 'USD',
          ratePercent,
          status: 'CREDITED',
          ledgerTxId: ledgerTx.id,
        },
      });

      await tx.notification.create({
        data: {
          userId: sponsorId,
          title: 'Video Referral Commission Credited',
          message: `+$${(commissionCents / 100).toFixed(2)} USD (${ratePercent}% on ${sourceUser.fullName}'s video reward) credited instantly to your My Earnings.`,
          type: 'SUCCESS',
        },
      });

      return created;
    });
  }

  /**
   * Part 4 #1 & #2: Daily 24-hour Referral Commission Settlement (legacy catch-up only).
   * Skips any video reward claims that were already credited instantly via creditInstantVideoRewardCommission!
   */
  static async settleDailyReferralCommissions(options?: {
    cycleKey?: string;
    windowStart?: Date;
    windowEnd?: Date;
    executedById?: string;
    useCurrentCycle?: boolean;
  }) {
    if (!env.ENABLE_REFERRAL_COMMISSIONS) {
      return { settledCount: 0, totalCommissionCents: 0, cycleKey: null, skipped: 'DISABLED' };
    }

    const bonusSetting = await prisma.systemSetting.findUnique({ where: { key: 'BONUS_SETTINGS' } });
    if (bonusSetting) {
      try {
        const parsed = JSON.parse(bonusSetting.value);
        if (parsed?.referralBonus?.enabled === false) {
          return { settledCount: 0, totalCommissionCents: 0, cycleKey: null, skipped: 'PAUSED' };
        }
      } catch { }
    }

    const resetHour = await AccountLevelService.getDailyResetHour();
    const now = new Date();
    const refDate = options?.useCurrentCycle ? now : new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const defaultWin = AccountLevelService.getDailyWindow(resetHour, refDate);
    const cycleKey = options?.cycleKey || defaultWin.cycleKey;
    const windowStart = options?.windowStart || defaultWin.windowStart;
    const windowEnd = options?.windowEnd || defaultWin.windowEnd;
    const executedById = options?.executedById || 'SYSTEM';

    const config = await this.getReferralConfig();
    // Round 7 Part 1 #1: Strictly respect Daily Commission OFF switch AND dailyDirectRatePercent === 0
    const dailyFlatRaw = config.dailyDirectRatePercent;
    const hasDailyFlat = dailyFlatRaw !== null && dailyFlatRaw !== undefined && String(dailyFlatRaw) !== '';
    const dailyFlatRate = hasDailyFlat ? Number(dailyFlatRaw) : null;
    if (config.dailyCommissionEnabled === false || (dailyFlatRate !== null && dailyFlatRate <= 0)) {
      return { settledCount: 0, totalCommissionCents: 0, cycleKey: null, skipped: 'DAILY_DISABLED' };
    }
    const maxLimit = Number(config.maxCommissionReferrals ?? 0);

    // Gather all ad reward claims inside this 24-hour cycle (excluding any already paid instantly!)
    const claims = await prisma.rewardClaim.findMany({
      where: {
        OR: [
          { cycleKey },
          { claimedAt: { gte: windowStart, lt: windowEnd } },
        ],
      },
      select: { id: true, userId: true, amountCents: true },
    });

    const instantKeys = claims.map((c) => `INSTANT-${c.id}`);
    const alreadyInstant = instantKeys.length
      ? await prisma.referralCommission.findMany({
        where: { cycleKey: { in: instantKeys } },
        select: { cycleKey: true },
      })
      : [];
    const instantSet = new Set(alreadyInstant.map((r) => r.cycleKey));

    const earningsByUser = new Map<string, number>();
    for (const c of claims) {
      if (instantSet.has(`INSTANT-${c.id}`)) continue;
      earningsByUser.set(c.userId, (earningsByUser.get(c.userId) || 0) + c.amountCents);
    }

    if (earningsByUser.size === 0) {
      return { settledCount: 0, totalCommissionCents: 0, cycleKey };
    }

    const activeReferralIds = Array.from(earningsByUser.keys());
    const referredEarners = await prisma.user.findMany({
      where: {
        id: { in: activeReferralIds },
        referredById: { not: null },
        status: 'ACTIVE',
      },
      select: {
        id: true,
        fullName: true,
        referredById: true,
        isQualifiedReferral: true,
        packagePurchases: {
          where: { status: 'ACTIVE' },
          select: { id: true, paidFromOwnFundsCents: true, paidFromAdminCreditCents: true },
        },
      },
    });

    // Item #8: Referrals whose ONLY purchase was 100% admin-funded do NOT earn daily commission for sponsor
    const isOwnFundedReferral = (u: any) => {
      if (u.isQualifiedReferral) return true;
      return (u.packagePurchases || []).some(
        (p: any) => !(p.paidFromAdminCreditCents > 0 && p.paidFromOwnFundsCents === 0)
      );
    };

    // Group by sponsor so we compute accurate chronological referral positions
    const sponsorIds = Array.from(
      new Set(
        referredEarners
          .filter((u) => u.referredById && u.referredById !== u.id && isOwnFundedReferral(u))
          .map((u) => u.referredById!)
      )
    );

    let settledCount = 0;
    let totalCommissionCents = 0;

    for (const sponsorId of sponsorIds) {
      // Determine stable chronological positions of ALL qualified referrals for this sponsor
      const allSponsorRefs = await prisma.user.findMany({
        where: {
          referredById: sponsorId,
          OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, fullName: true },
      });

      const posMap = new Map<string, number>();
      allSponsorRefs.forEach((r, idx) => posMap.set(r.id, idx + 1));

      const sponsorEarners = referredEarners.filter(
        (u) => u.referredById === sponsorId && posMap.has(u.id)
      );

      for (const refUser of sponsorEarners) {
        const position = posMap.get(refUser.id) || 1;
        if (maxLimit > 0 && position > maxLimit) {
          continue;
        }

        const sourceEarningsCents = earningsByUser.get(refUser.id) || 0;
        if (sourceEarningsCents <= 0) continue;

        const ratePercent =
          dailyFlatRate !== null && dailyFlatRate > 0
            ? dailyFlatRate
            : this.resolvePositionRate(position, config);
        const commissionCents = Math.max(1, Math.round((sourceEarningsCents * ratePercent) / 100));
        if (commissionCents <= 0) continue;

        // Idempotency check: never double-pay for the same (sponsor, referral, cycleKey)
        const existing = await prisma.referralCommission.findFirst({
          where: {
            beneficiaryId: sponsorId,
            sourceUserId: refUser.id,
            cycleKey,
          },
        });
        if (existing) continue;

        await prisma.$transaction(async (tx) => {
          const beneficiaryAccount = await LedgerService.getOrCreateAccount(
            tx,
            AccountType.USER_REFERRAL,
            Currency.USD,
            sponsorId
          );
          const sysExpenseAccount = await LedgerService.getOrCreateAccount(
            tx,
            AccountType.SYSTEM_EXPENSE_REFERRALS,
            Currency.USD,
            null
          );

          const ref = `REF-DAILY-${sponsorId.slice(0, 6)}-${refUser.id.slice(0, 6)}-${cycleKey}`;
          const ledgerTx = await LedgerService.postTransaction(
            {
              reference: ref,
              transactionType: LedgerTransactionType.REFERRAL_COMMISSION,
              currency: Currency.USD,
              description: `Daily Referral Commission (#${position}, ${ratePercent}%) on ${refUser.fullName}'s $${(sourceEarningsCents / 100).toFixed(2)} daily ad earnings (${cycleKey})`,
              postedById: executedById,
              entries: [
                {
                  accountId: sysExpenseAccount.id,
                  entryType: EntryType.DEBIT,
                  amountCents: commissionCents,
                },
                {
                  accountId: beneficiaryAccount.id,
                  entryType: EntryType.CREDIT,
                  amountCents: commissionCents,
                },
              ],
            },
            tx
          );

          await tx.referralCommission.create({
            data: {
              beneficiaryId: sponsorId,
              sourceUserId: refUser.id,
              revenueEventId: null,
              commissionType: 'DAILY_AD_EARNINGS',
              cycleKey,
              sourceEarningsCents,
              positionNumber: position,
              commissionCents,
              currency: 'USD',
              ratePercent,
              status: 'CREDITED',
              ledgerTxId: ledgerTx.id,
            },
          });

          await tx.notification.create({
            data: {
              userId: sponsorId,
              title: 'Daily Referral Commission Credited',
              message: `+$${(commissionCents / 100).toFixed(2)} USD (${ratePercent}% on ${refUser.fullName}'s $${(sourceEarningsCents / 100).toFixed(2)} ad earnings) credited to your Referral Earnings.`,
              type: 'SUCCESS',
            },
          });
        });

        settledCount++;
        totalCommissionCents += commissionCents;
      }
    }

    return { settledCount, totalCommissionCents, cycleKey };
  }

  /**
   * Legacy helper kept for backwards compatibility if called directly.
   */
  static async processCommissionForRevenueEvent(
    sourceUserId: string,
    _revenueEventId: string,
    netRevenueCents: number,
    _currency: Currency,
    tx: Prisma.TransactionClient
  ) {
    return this.markReferralQualifiedOnPurchase(sourceUserId, netRevenueCents, tx);
  }

  /**
   * Greedy highest-tier-first matcher for Package-Price Tier Target Requirements.
   * Example: requirements = [{ minPriceUSD: 50, count: 6 }, { minPriceUSD: 500, count: 3 }, { minPriceUSD: 1000, count: 2 }]
   * Each referred user can satisfy at most ONE slot (matching highest required minPriceUSD first).
   * Even if a member brings 20 x $50 referrals, the $500 and $1,000 slots remain unmet!
   */
  static evaluatePackageRequirements(
    referralMaxPricesUSD: number[],
    requirements: Array<{ minPriceUSD: number; count: number; label?: string }>
  ) {
    const cleanReqs = (Array.isArray(requirements) ? requirements : [])
      .map((r) => ({
        minPriceUSD: Math.max(0, Number(r.minPriceUSD || 0)),
        count: Math.max(0, Math.floor(Number(r.count || 0))),
        label: r.label ? String(r.label) : `$${Number(r.minPriceUSD || 0)}+ Plan`,
      }))
      .filter((r) => r.count > 0);

    if (cleanReqs.length === 0) {
      return { allMet: true, slots: [] as Array<{ minPriceUSD: number; label: string; required: number; completed: number; met: boolean }> };
    }

    // Sort requirements highest minPriceUSD first for strict greedy matching
    const sortedReqs = [...cleanReqs].sort((a, b) => b.minPriceUSD - a.minPriceUSD);
    const pool = [...referralMaxPricesUSD].sort((a, b) => b - a);
    const used = new Array(pool.length).fill(false);

    const resultsByKey = sortedReqs.map((req) => {
      let matched = 0;
      for (let i = 0; i < pool.length && matched < req.count; i++) {
        if (!used[i] && pool[i] >= req.minPriceUSD) {
          used[i] = true;
          matched++;
        }
      }
      return {
        minPriceUSD: req.minPriceUSD,
        label: req.label,
        required: req.count,
        completed: matched,
        met: matched >= req.count,
      };
    });

    // Return sorted ascending by minPriceUSD for clean UI display ($50 -> $500 -> $1000)
    const displaySlots = resultsByKey.sort((a, b) => a.minPriceUSD - b.minPriceUSD);
    return {
      allMet: displaySlots.every((s) => s.met),
      slots: displaySlots,
    };
  }

  /**
   * Awards one-time milestone rewards dynamically based on REFERRAL_CONFIG
   * Supports optional package-tier breakdown (`r.packageRequirements`)!
   */
  static async checkAndAwardMilestones(
    beneficiaryId: string,
    currency: Currency,
    tx: Prisma.TransactionClient,
    passedConfig?: any
  ) {
    const config = passedConfig || (await this.getReferralConfig());
    const qualifiedReferralsList = await tx.user.findMany({
      where: {
        referredById: beneficiaryId,
        OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
      },
      select: {
        id: true,
        packagePurchases: {
          where: { status: { in: ['ACTIVE', 'UPGRADED', 'DOWNGRADED'] } },
          include: { package: { select: { priceCents: true } } },
        },
      },
    });
    const qualifiedCount = qualifiedReferralsList.length;
    const referralMaxPricesUSD = qualifiedReferralsList.map((u) => {
      let maxCents = 0;
      for (const p of u.packagePurchases || []) {
        const c = Math.max(Number(p.priceCentsPaid || 0), Number(p.package?.priceCents || 0));
        if (c > maxCents) maxCents = c;
      }
      return maxCents / 100;
    });

    const ranks = config.ranks || DEFAULT_REFERRAL_CONFIG.ranks;
    for (const r of ranks) {
      if (!r.milestoneAt || r.milestoneAt <= 0 || !r.milestoneRewardUSD || r.milestoneRewardUSD <= 0) {
        continue;
      }

      const pkgReqs = Array.isArray(r.packageRequirements) ? r.packageRequirements : [];
      // Item #4: When package-tier requirements are configured, let the member claim manually via the Claim Bonus button!
      if (pkgReqs.length > 0) {
        continue;
      }

      const pkgCheck = this.evaluatePackageRequirements(referralMaxPricesUSD, pkgReqs);
      if (qualifiedCount >= r.milestoneAt && pkgCheck.allMet) {
        const existingClaim = await tx.referralMilestoneClaim.findUnique({
          where: {
            userId_rankName: {
              userId: beneficiaryId,
              rankName: r.key,
            },
          },
        });

        if (!existingClaim) {
          const rewardCents = Math.round(r.milestoneRewardUSD * 100);
          const beneficiaryAccount = await LedgerService.getOrCreateAccount(
            tx,
            AccountType.USER_REFERRAL,
            Currency.USD,
            beneficiaryId
          );

          const sysExpenseAccount = await LedgerService.getOrCreateAccount(
            tx,
            AccountType.SYSTEM_EXPENSE_REFERRALS,
            Currency.USD,
            null
          );

          const ref = `MILESTONE-${r.key}-${beneficiaryId.slice(0, 8)}-${Date.now()}`;
          const ledgerTx = await LedgerService.postTransaction(
            {
              reference: ref,
              transactionType: LedgerTransactionType.MILESTONE_REWARD,
              currency: Currency.USD,
              description: `${r.name} Milestone Reward (${r.milestoneAt} Qualified Referrals)`,
              entries: [
                {
                  accountId: sysExpenseAccount.id,
                  entryType: EntryType.DEBIT,
                  amountCents: rewardCents,
                },
                {
                  accountId: beneficiaryAccount.id,
                  entryType: EntryType.CREDIT,
                  amountCents: rewardCents,
                },
              ],
            },
            tx
          );

          await tx.referralMilestoneClaim.create({
            data: {
              userId: beneficiaryId,
              rankName: r.key,
              qualifiedCount: r.milestoneAt,
              rewardAmountCents: rewardCents,
              currency: 'USD',
              ledgerTxId: ledgerTx.id,
            },
          });

          await tx.notification.create({
            data: {
              userId: beneficiaryId,
              title: `🎉 ${r.name} Rank & Milestone Reward Unlocked!`,
              message: `Congratulations! You reached ${r.name} (${qualifiedCount} qualified referrals) and earned a one-time +$${r.milestoneRewardUSD.toFixed(2)} USD bonus in your Referral Wallet.`,
              type: 'SUCCESS',
            },
          });
        }
      }
    }
  }

  static async transferReferralToMainBalance(userId: string, amountCents: number) {
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      throw new Error('Transfer amount must be a positive integer in cents.');
    }

    const res = await prisma.$transaction(async (tx) => {
      const referralAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.USER_REFERRAL,
        Currency.USD,
        userId
      );

      if (referralAccount.balanceCents < amountCents) {
        throw new Error(
          `Insufficient referral funds. Available: $${(referralAccount.balanceCents / 100).toFixed(2)}, Requested: $${(amountCents / 100).toFixed(2)}`
        );
      }

      const availableAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.USER_AVAILABLE,
        Currency.USD,
        userId
      );

      const ref = `REF-CONV-${userId.slice(0, 8)}-${Date.now()}`;

      const ledgerTx = await LedgerService.postTransaction(
        {
          reference: ref,
          transactionType: LedgerTransactionType.REFERRAL_CONVERT,
          currency: Currency.USD,
          description: `Transferred $${(amountCents / 100).toFixed(2)} USD from Referral Wallet into Main Account`,
          postedById: userId,
          entries: [
            {
              accountId: referralAccount.id,
              entryType: EntryType.DEBIT,
              amountCents,
            },
            {
              accountId: availableAccount.id,
              entryType: EntryType.CREDIT,
              amountCents,
            },
          ],
        },
        tx
      );

      await tx.auditLog.create({
        data: {
          userId,
          action: 'REFERRAL_WALLET_CONVERSION',
          resourceType: 'WalletTransfer',
          resourceId: ledgerTx.id,
          details: JSON.stringify({
            amountCents,
            reference: ref,
            source: 'USER_REFERRAL',
            destination: 'USER_AVAILABLE',
          }),
        },
      });

      return {
        success: true,
        transferredCents: amountCents,
        newReferralBalanceCents: referralAccount.balanceCents - amountCents,
        newAvailableBalanceCents: availableAccount.balanceCents + amountCents,
        reference: ref,
      };
    });

    await NotificationService.send({
      userId,
      eventKey: 'rewardCredited',
      title: 'Referral Balance Transferred',
      message: `Successfully transferred $${(amountCents / 100).toFixed(2)} USD from your Referral Wallet into your Main Account.`,
      type: 'SUCCESS',
    });

    return res;
  }

  static async getReferralRankAndProgress(userId: string) {
    const config = await this.getReferralConfig();
    const totalReferrals = await prisma.user.count({
      where: { referredById: userId },
    });

    // Part 11: Exact same qualification rule as getUserReferralSummary so counters ALWAYS agree 100%!
    const qualifiedReferralsList = await prisma.user.findMany({
      where: {
        referredById: userId,
        OR: [{ isQualifiedReferral: true }, { packagePurchases: { some: { status: 'ACTIVE' } } }],
      },
      select: {
        id: true,
        packagePurchases: {
          where: { status: { in: ['ACTIVE', 'UPGRADED', 'DOWNGRADED'] } },
          include: { package: { select: { priceCents: true } } },
        },
      },
    });
    const qualifiedReferrals = qualifiedReferralsList.length;
    const referralMaxPricesUSD = qualifiedReferralsList.map((u) => {
      let maxCents = 0;
      for (const p of u.packagePurchases || []) {
        const c = Math.max(Number(p.priceCentsPaid || 0), Number(p.package?.priceCents || 0));
        if (c > maxCents) maxCents = c;
      }
      return maxCents / 100;
    });

    // Part 5 (c): Strictly follow the rank & milestone table configured in Admin Panel (sorted by minQualified)
    const ranks: Array<any> = [...(config.ranks || DEFAULT_REFERRAL_CONFIG.ranks)].sort(
      (a, b) => Number(a.minQualified ?? 0) - Number(b.minQualified ?? 0)
    );
    let currentRankIdx = 0;
    for (let i = 0; i < ranks.length; i++) {
      if (qualifiedReferrals >= Number(ranks[i].minQualified ?? 0)) {
        currentRankIdx = i;
      }
    }
    const currentRankObj = ranks[currentRankIdx] || ranks[0];
    // Round 7 Part 7: Next rank / milestone MUST ALWAYS be strictly above current rank (never Diamond -> Diamond!)
    const nextRankObj = currentRankIdx + 1 < ranks.length ? ranks[currentRankIdx + 1] : null;
    const targetQualified = nextRankObj
      ? Number(nextRankObj.minQualified ?? nextRankObj.milestoneAt ?? 0)
      : Number(currentRankObj?.milestoneAt || currentRankObj?.maxQualified || qualifiedReferrals);
    const nextRewardUSD = nextRankObj ? Number(nextRankObj.milestoneRewardUSD ?? 0) : 0;

    const milestoneClaims = await prisma.referralMilestoneClaim.findMany({
      where: { userId },
      orderBy: { claimedAt: 'desc' },
    });
    const claimedKeys = new Set(milestoneClaims.map((m) => m.rankName));

    // Detailed Referral Target Bonuses with Package-Tier breakdown for Top of Referrals Page
    const targetBonuses = ranks
      .filter((r) => Number(r.milestoneAt || 0) > 0 && Number(r.milestoneRewardUSD || 0) > 0)
      .map((r) => {
        const pkgEval = this.evaluatePackageRequirements(referralMaxPricesUSD, r.packageRequirements || []);
        const countMet = qualifiedReferrals >= Number(r.milestoneAt || 0);
        const claimed = claimedKeys.has(r.key);
        return {
          key: r.key,
          name: r.name,
          milestoneAt: Number(r.milestoneAt || 0),
          rewardUSD: Number(r.milestoneRewardUSD || 0),
          qualifiedReferrals,
          countMet,
          packageRequirements: pkgEval.slots,
          allMet: countMet && pkgEval.allMet,
          claimed,
        };
      });

    return {
      currentRank: currentRankObj?.name || 'New',
      nextRank: nextRankObj ? nextRankObj.name : null,
      totalReferrals,
      qualifiedReferrals,
      targetQualified,
      remainingToNext: nextRankObj ? Math.max(0, targetQualified - qualifiedReferrals) : 0,
      nextRewardUSD,
      milestoneClaims,
      targetBonuses,
      config: { ...config, ranks },
    };
  }

  /**
   * Item #4: Manual Claim button for Referral Target / Milestone Bonus!
   * Strictly verifies total valid referrals AND package-tier requirements before crediting USER_REFERRAL.
   */
  static async claimMilestoneBonus(userId: string, rankKey: string) {
    const progress = await this.getReferralRankAndProgress(userId);
    const target = (progress.targetBonuses || []).find(
      (t: any) => String(t.key).toUpperCase() === String(rankKey || '').trim().toUpperCase()
    );
    if (!target) {
      throw { statusCode: 404, code: 'TARGET_NOT_FOUND', message: 'Referral target bonus not found.' };
    }
    if (target.claimed) {
      throw { statusCode: 400, code: 'ALREADY_CLAIMED', message: 'You have already claimed this target bonus.' };
    }
    if (!target.allMet) {
      throw {
        statusCode: 400,
        code: 'TARGET_NOT_MET',
        message: 'Target requirements are not completed yet. Complete all required package referrals first.',
      };
    }

    const rewardCents = Math.round(Number(target.rewardUSD || 0) * 100);
    if (rewardCents <= 0) {
      throw { statusCode: 400, code: 'INVALID_REWARD', message: 'No bonus reward is configured for this target.' };
    }

    const claim = await prisma.$transaction(async (tx) => {
      const existing = await tx.referralMilestoneClaim.findUnique({
        where: { userId_rankName: { userId, rankName: target.key } },
      });
      if (existing) {
        throw { statusCode: 400, code: 'ALREADY_CLAIMED', message: 'You have already claimed this target bonus.' };
      }

      const beneficiaryAccount = await LedgerService.getOrCreateAccount(tx, AccountType.USER_REFERRAL, Currency.USD, userId);
      const sysExpenseAccount = await LedgerService.getOrCreateAccount(tx, AccountType.SYSTEM_EXPENSE_REFERRALS, Currency.USD, null);
      const ref = `MILESTONE-CLAIM-${target.key}-${userId.slice(0, 8)}-${Date.now()}`;

      const ledgerTx = await LedgerService.postTransaction(
        {
          reference: ref,
          transactionType: LedgerTransactionType.MILESTONE_REWARD,
          currency: Currency.USD,
          description: `${target.name} Referral Target Bonus Claimed (+$${target.rewardUSD.toFixed(2)} USD)`,
          entries: [
            { accountId: sysExpenseAccount.id, entryType: EntryType.DEBIT, amountCents: rewardCents },
            { accountId: beneficiaryAccount.id, entryType: EntryType.CREDIT, amountCents: rewardCents },
          ],
        },
        tx
      );

      const created = await tx.referralMilestoneClaim.create({
        data: {
          userId,
          rankName: target.key,
          qualifiedCount: target.milestoneAt,
          rewardAmountCents: rewardCents,
          currency: 'USD',
          ledgerTxId: ledgerTx.id,
        },
      });

      await tx.notification.create({
        data: {
          userId,
          title: `🎉 ${target.name} Target Bonus Claimed!`,
          message: `+$${target.rewardUSD.toFixed(2)} USD has been credited to your Referral Earnings wallet.`,
          type: 'SUCCESS',
        },
      });

      return created;
    });

    return {
      claim,
      rewardUSD: target.rewardUSD,
      rankName: target.name,
    };
  }

  static async getUserReferralSummary(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        referralCode: true,
        referrals: {
          select: {
            id: true,
            fullName: true,
            email: true,
            status: true,
            isQualifiedReferral: true,
            createdAt: true,
            packagePurchases: {
              where: { status: 'ACTIVE' },
              select: { id: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        referralCommissions: {
          include: {
            sourceUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!user) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'User not found.' };
    }

    const totalReferrals = user.referrals.length;
    const qualifiedReferrals = user.referrals.filter((r) => r.isQualifiedReferral || r.packagePurchases.length > 0).length;

    const rankProgress = await this.getReferralRankAndProgress(userId);
    const resetHour = await AccountLevelService.getDailyResetHour();
    const cycle = AccountLevelService.getDailyWindow(resetHour);

    // Item #11: Milestone bonuses MUST count inside Total Commissions AND appear in Commission History!
    let totalCommissionCents = 0;
    for (const c of user.referralCommissions) {
      totalCommissionCents += c.commissionCents;
    }
    const milestoneItems = (rankProgress.milestoneClaims || []).map((m: any) => {
      totalCommissionCents += Number(m.rewardAmountCents || 0);
      return {
        id: `milestone-${m.id}`,
        sourceUserId: userId,
        sourceUserName: `${m.rankName} Rank Milestone Bonus`,
        positionNumber: null,
        commissionType: 'RANK_MILESTONE',
        status: 'CREDITED',
        cycleKey: null,
        sourceEarningsCents: null,
        commissionCents: Number(m.rewardAmountCents || 0),
        currency: 'USD',
        ratePercent: 0,
        createdAt: m.claimedAt instanceof Date ? m.claimedAt.toISOString() : String(m.claimedAt),
      };
    });

    // Stable chronological position numbers for ALL qualified referrals (1, 2, 3, 4, 5...)
    const qualifiedAsc = [...user.referrals]
      .filter((r) => r.isQualifiedReferral || r.packagePurchases.length > 0)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const positionBySourceUserId = new Map<string, number>();
    qualifiedAsc.forEach((r, idx) => {
      positionBySourceUserId.set(r.id, idx + 1);
    });

    // Compute live preview of today's accruing daily referral commissions (settled every 24h)
    const qualifiedIds = qualifiedAsc.map((r) => r.id);
    const todayClaims = qualifiedIds.length
      ? await prisma.rewardClaim.findMany({
        where: {
          userId: { in: qualifiedIds },
          OR: [
            { cycleKey: cycle.cycleKey },
            { claimedAt: { gte: cycle.windowStart, lt: cycle.windowEnd } },
          ],
        },
        select: { userId: true, amountCents: true },
      })
      : [];
    const todayEarnedByRef = new Map<string, number>();
    for (const cl of todayClaims) {
      todayEarnedByRef.set(cl.userId, (todayEarnedByRef.get(cl.userId) || 0) + cl.amountCents);
    }

    const maxLimit = Number(rankProgress.config?.maxCommissionReferrals ?? 0);
    const dailyFlatRaw = rankProgress.config?.dailyDirectRatePercent;
    const hasDailyFlat = dailyFlatRaw !== null && dailyFlatRaw !== undefined && String(dailyFlatRaw) !== '';
    const dailyFlatRate = hasDailyFlat ? Number(dailyFlatRaw) : null;
    const dailyEnabled =
      rankProgress.config?.dailyCommissionEnabled !== false &&
      (dailyFlatRate === null || dailyFlatRate > 0);

    // Video reward commissions are credited instantly now — show today's credited video commissions (0 when OFF)
    const todayCreditedCommissionCents = dailyEnabled
      ? user.referralCommissions
          .filter(
            (c) =>
              c.commissionType === 'VIDEO_REWARD_COMMISSION' &&
              c.createdAt >= cycle.windowStart &&
              c.createdAt < cycle.windowEnd
          )
          .reduce((sum, c) => sum + c.commissionCents, 0)
      : 0;
    const todayPendingCommissionCents = todayCreditedCommissionCents;

    // Sort referrals: qualified first by their true qualification position, then pending by join date
    const enrichedReferrals = user.referrals.map((r) => {
      const isQualified = r.isQualifiedReferral || r.packagePurchases.length > 0;
      const positionNumber = positionBySourceUserId.get(r.id) ?? null;
      return {
        id: r.id,
        fullName: r.fullName,
        email: r.email,
        status: r.status,
        isQualified,
        positionNumber,
        todayAdEarningsCents: todayEarnedByRef.get(r.id) || 0,
        createdAt: r.createdAt.toISOString(),
        hasActivePackage: r.packagePurchases.length > 0,
      };
    });
    enrichedReferrals.sort((a, b) => {
      if (a.positionNumber !== null && b.positionNumber !== null) return a.positionNumber - b.positionNumber;
      if (a.positionNumber !== null) return -1;
      if (b.positionNumber !== null) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return {
      referralCode: user.referralCode,
      referralLink: `${env.CORS_ORIGIN === '*' ? 'https://u-ads.com' : env.CORS_ORIGIN}/signup?ref=${user.referralCode}`,
      totalReferrals,
      qualifiedReferrals,
      totalCommissionCents,
      dailyCommissionMode: dailyEnabled,
      todayPendingCommissionCents,
      nextSettlementAt: cycle.windowEnd.toISOString(),
      currency: 'USD',
      rankProgress,
      referralConfig: rankProgress.config,
      referrals: enrichedReferrals,
      commissions: [
        ...user.referralCommissions.map((c) => ({
          id: c.id,
          sourceUserId: c.sourceUserId,
          sourceUserName: c.sourceUser.fullName,
          positionNumber: (c as any).positionNumber ?? positionBySourceUserId.get(c.sourceUserId) ?? null,
          commissionType: (c as any).commissionType || 'DAILY_AD_EARNINGS',
          status: (c as any).status || 'CREDITED',
          cycleKey: (c as any).cycleKey || null,
          sourceEarningsCents: (c as any).sourceEarningsCents ?? null,
          commissionCents: c.commissionCents,
          currency: 'USD',
          ratePercent: c.ratePercent,
          createdAt: c.createdAt.toISOString(),
        })),
        ...milestoneItems,
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    };
  }
}
