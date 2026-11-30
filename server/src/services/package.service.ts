import prisma from '../lib/prisma.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { AccountLevelService } from './accountLevel.service.js';
import { AccountType, Currency, EntryType, LedgerTransactionType } from '../types/index.js';
import { ReferralService } from './referral.service.js';
import { DEFAULT_BONUS_SETTINGS } from './bootstrap.service.js';

export class PackageService {
  static async getAllPackages(onlyActive = true, userId?: string) {
    const [packages, bonusRow, refConfig, activePurchase, publishedVideos] = await Promise.all([
      prisma.package.findMany({
        where: onlyActive ? { isActive: true } : {},
        orderBy: { priceCents: 'asc' },
      }),
      prisma.systemSetting.findUnique({ where: { key: 'BONUS_SETTINGS' } }),
      ReferralService.getReferralConfig().catch(() => null),
      userId
        ? prisma.packagePurchase.findFirst({
            where: { userId, status: 'ACTIVE' },
            orderBy: { purchasedAt: 'desc' },
            include: { package: true },
          })
        : Promise.resolve(null),
      prisma.video.findMany({
        where: { isPublished: true, assignedUserId: null },
        select: { minAccountLevel: true, minPackageTier: true, rewardAmountCents: true, isLocked: true },
      }),
    ]);

    let bonusSettings = DEFAULT_BONUS_SETTINGS;
    if (bonusRow) {
      try {
        bonusSettings = { ...DEFAULT_BONUS_SETTINGS, ...JSON.parse(bonusRow.value) };
      } catch {}
    }
    const videoBonus: any = bonusSettings.videoBonus || DEFAULT_BONUS_SETTINGS.videoBonus;
    const baseRewardCents = Number(videoBonus.defaultRewardCents ?? 50);
    const globalPct = Number(videoBonus.globalPercent ?? 100);
    const levelPcts: Record<string, number> = videoBonus.levelPercentages || {
      LEVEL_1: 100,
      LEVEL_2: 125,
      LEVEL_3: 150,
      LEVEL_4: 200,
      LEVEL_5: 250,
    };

    const levelRank: Record<string, number> = {
      NEW_USER: 0,
      LEVEL_1: 1,
      LEVEL_2: 2,
      LEVEL_3: 3,
      LEVEL_4: 4,
      LEVEL_5: 5,
    };

    const currentPriceCents = activePurchase?.package?.priceCents ?? activePurchase?.priceCentsPaid ?? 0;

    return packages.map((pkg, idx) => {
      const levelKey = AccountLevelService.mapPackageToLevel(pkg.name, packages);
      const pkgRank = levelRank[levelKey] ?? idx + 1;
      const lvlPct = Number(levelPcts[levelKey] ?? 100);
      const computedRewardCents = Math.max(
        1,
        Math.round((baseRewardCents * (globalPct / 100)) * (lvlPct / 100))
      );
      const customReward = (pkg as any).customRewardCents;
      const perVideoRewardCents =
        typeof customReward === 'number' && customReward > 0 ? customReward : computedRewardCents;

      const isCurrentPlan = Boolean(activePurchase && activePurchase.packageId === pkg.id);
      const isOwnedOrLower = Boolean(activePurchase && pkg.priceCents <= currentPriceCents);
      const isUpgrade = Boolean(activePurchase && pkg.priceCents > currentPriceCents);
      const upgradeDiffCents = isUpgrade ? Math.max(0, pkg.priceCents - currentPriceCents) : pkg.priceCents;

      const pos1Rate = refConfig?.commissionRates?.pos1 ?? 5;
      const pos5Rate = refConfig?.commissionRates?.pos5 ?? 15;
      let parsedFeatures: string[] = [];
      try {
        const arr = JSON.parse(pkg.features || '[]');
        if (Array.isArray(arr)) parsedFeatures = arr.filter((x) => typeof x === 'string' && x.trim().length > 0);
      } catch {}

      return {
        ...pkg,
        levelKey,
        levelLabel: (pkg as any).levelLabel || levelKey.replace('_', ' '),
        validityLabel: (pkg as any).validityLabel || 'Lifetime',
        isLifetime: true,
        perVideoRewardCents,
        // S9: Honor the Admin's exact configured videoLimit (e.g. 15 ads shows 15 ads, never capped at 10!)
        unlockedAdsCount: pkg.videoLimit,
        referralRateRange: (pkg as any).referralRateLabel || `${pos1Rate}%–${pos5Rate}%`,
        featuresList: parsedFeatures,
        isCurrentPlan,
        isOwnedOrLower,
        isUpgrade,
        currentPlanName: activePurchase?.packageName || null,
        currentPlanPriceCents: currentPriceCents,
        upgradeDiffCents,
        effectiveCostCents: upgradeDiffCents,
      };
    });
  }

  static async getPackageById(id: string) {
    return await prisma.package.findUnique({
      where: { id },
    });
  }

  static async getUserActivePackage(userId: string) {
    return await prisma.packagePurchase.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { purchasedAt: 'desc' },
      include: { package: true },
    });
  }

  static async getUserPurchases(userId: string) {
    return await prisma.packagePurchase.findMany({
      where: { userId },
      orderBy: { purchasedAt: 'desc' },
      include: { package: true },
    });
  }

  /**
   * Lifetime package subscription or upgrade (Part 1 Rules 1, 3, 4; Part 3 #4; Part 4 #3).
   * - Upgrading from an active package charges ONLY the price difference!
   * - Payment source can be:
   *   - 'SUBSCRIPTION_CREDIT' (deposited credit only)
   *   - 'EARNINGS' (withdrawable Video Ad Rewards + Referral Wallet + Bonuses)
   *   - 'COMBINED' (uses Subscription Credit first, then fills remainder from Earned wallets)
   * Returns an exact paymentBreakdown showing how much was deducted from each wallet.
   */
  static async purchasePackageWithWallet(
    userId: string,
    packageId: string,
    paymentSource: 'SUBSCRIPTION_CREDIT' | 'EARNINGS' | 'COMBINED' = 'COMBINED'
  ) {
    const pkg = await prisma.package.findUnique({
      where: { id: packageId },
    });

    if (!pkg || !pkg.isActive) {
      throw { statusCode: 400, code: 'PACKAGE_UNAVAILABLE', message: 'The requested package is inactive or not found.' };
    }

    const activePurchase = await prisma.packagePurchase.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { purchasedAt: 'desc' },
      include: { package: true },
    });

    let isUpgrade = false;
    let amountToDeductCents = pkg.priceCents;
    let previousPackageName: string | null = null;

    if (activePurchase) {
      const currentValueCents = activePurchase.package?.priceCents ?? activePurchase.priceCentsPaid;
      if (pkg.id === activePurchase.packageId || pkg.priceCents <= currentValueCents) {
        throw {
          statusCode: 400,
          code: 'ALREADY_ON_TIER_OR_HIGHER',
          message: `You already hold the ${activePurchase.packageName} lifetime plan ($${(currentValueCents / 100).toFixed(2)}). Choose a higher tier to upgrade.`,
        };
      }
      isUpgrade = true;
      previousPackageName = activePurchase.packageName;
      amountToDeductCents = Math.max(0, pkg.priceCents - currentValueCents);
    }

    const chosenCurrency = Currency.USD;
    const breakdown = {
      paymentSource,
      subscriptionCreditCents: 0,
      videoRewardsCents: 0,
      referralCents: 0,
      bonusesCents: 0,
      totalPaidCents: amountToDeductCents,
    };

    const purchase = await prisma.$transaction(async (tx) => {
      const [subAccount, videoAccount, refAccount, bonusAccount, systemRevAccount] = await Promise.all([
        LedgerService.getOrCreateAccount(tx, AccountType.USER_AVAILABLE, chosenCurrency, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.USER_VIDEO_REWARDS, chosenCurrency, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.USER_REFERRAL, chosenCurrency, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.USER_OTHER_REWARDS, chosenCurrency, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.SYSTEM_REVENUE_PACKAGES, chosenCurrency, null),
      ]);

      const earnedTotal =
        Math.max(0, videoAccount.balanceCents) +
        Math.max(0, refAccount.balanceCents) +
        Math.max(0, bonusAccount.balanceCents);
      const subTotal = Math.max(0, subAccount.balanceCents);

      if (paymentSource === 'SUBSCRIPTION_CREDIT' && subTotal < amountToDeductCents) {
        throw {
          statusCode: 400,
          code: 'INSUFFICIENT_FUNDS',
          message: `Insufficient Credit Balance. Required: $${(amountToDeductCents / 100).toFixed(2)} USD, Available Credit Balance: $${(subTotal / 100).toFixed(2)} USD. Switch payment source to Earnings or Combined, or deposit funds first.`,
        };
      }
      if (paymentSource === 'EARNINGS' && earnedTotal < amountToDeductCents) {
        throw {
          statusCode: 400,
          code: 'INSUFFICIENT_FUNDS',
          message: `Insufficient withdrawable earnings. Required: $${(amountToDeductCents / 100).toFixed(2)} USD, Available Earnings: $${(earnedTotal / 100).toFixed(2)} USD.`,
        };
      }
      if (paymentSource === 'COMBINED' && subTotal + earnedTotal < amountToDeductCents) {
        throw {
          statusCode: 400,
          code: 'INSUFFICIENT_FUNDS',
          message: `Insufficient combined balance. Required: $${(amountToDeductCents / 100).toFixed(2)} USD, Available Credit Balance: $${(subTotal / 100).toFixed(2)} + Earnings: $${(earnedTotal / 100).toFixed(2)} USD. Please deposit funds first.`,
        };
      }

      // Compute exact split per wallet according to chosen paymentSource
      let remaining = amountToDeductCents;
      const debitEntries: Array<{ accountId: string; entryType: EntryType; amountCents: number }> = [];

      const takeFrom = (account: { id: string; balanceCents: number }, field: keyof typeof breakdown) => {
        if (remaining <= 0 || account.balanceCents <= 0) return;
        const take = Math.min(remaining, account.balanceCents);
        if (take > 0) {
          (breakdown as any)[field] = take;
          debitEntries.push({ accountId: account.id, entryType: EntryType.DEBIT, amountCents: take });
          remaining -= take;
        }
      };

      if (paymentSource === 'SUBSCRIPTION_CREDIT') {
        takeFrom(subAccount, 'subscriptionCreditCents');
      } else if (paymentSource === 'EARNINGS') {
        takeFrom(videoAccount, 'videoRewardsCents');
        takeFrom(refAccount, 'referralCents');
        takeFrom(bonusAccount, 'bonusesCents');
      } else {
        // COMBINED: subscription credit first, then earned wallets
        takeFrom(subAccount, 'subscriptionCreditCents');
        takeFrom(videoAccount, 'videoRewardsCents');
        takeFrom(refAccount, 'referralCents');
        takeFrom(bonusAccount, 'bonusesCents');
      }

      const sourceParts: string[] = [];
      if (breakdown.subscriptionCreditCents > 0) {
        sourceParts.push(`Credit Balance $${(breakdown.subscriptionCreditCents / 100).toFixed(2)}`);
      }
      if (breakdown.videoRewardsCents > 0) {
        sourceParts.push(`Video Ad Rewards $${(breakdown.videoRewardsCents / 100).toFixed(2)}`);
      }
      if (breakdown.referralCents > 0) {
        sourceParts.push(`Referral Earnings $${(breakdown.referralCents / 100).toFixed(2)}`);
      }
      if (breakdown.bonusesCents > 0) {
        sourceParts.push(`Bonus Rewards $${(breakdown.bonusesCents / 100).toFixed(2)}`);
      }
      const sourceLabel = sourceParts.length > 0 ? ` [${sourceParts.join(' + ')}]` : '';

      if (amountToDeductCents > 0 && debitEntries.length > 0) {
        const reference = `${isUpgrade ? 'PKG-UPG' : 'PKG-BUY'}-${userId.slice(0, 8)}-${pkg.id.slice(0, 8)}-${Date.now()}`;
        await LedgerService.postTransaction(
          {
            reference,
            transactionType: LedgerTransactionType.PACKAGE_PURCHASE,
            currency: chosenCurrency,
            description: isUpgrade
              ? `Package upgrade: ${previousPackageName} → ${pkg.name} (paid difference: $${(amountToDeductCents / 100).toFixed(2)} USD)${sourceLabel}`
              : `Lifetime package subscription: ${pkg.name} ($${(pkg.priceCents / 100).toFixed(2)} USD)${sourceLabel}`,
            entries: [
              ...debitEntries,
              {
                accountId: systemRevAccount.id,
                entryType: EntryType.CREDIT,
                amountCents: amountToDeductCents,
              },
            ],
          },
          tx
        );
      }

      // Mark previous active package as UPGRADED
      if (isUpgrade && activePurchase) {
        await tx.packagePurchase.update({
          where: { id: activePurchase.id },
          data: { status: 'UPGRADED' },
        });
      }

      const newPurchase = await tx.packagePurchase.create({
        data: {
          userId,
          packageId: pkg.id,
          packageName: pkg.name,
          priceCentsPaid: pkg.priceCents, // Record full tier value so future upgrades compute difference accurately
          currency: chosenCurrency,
          videoLimitGranted: pkg.videoLimit,
          status: 'ACTIVE',
          expiresAt: null, // Lifetime subscription
        },
      });

      const revenueEvent = await tx.revenueEvent.create({
        data: {
          sourcePurchaseId: newPurchase.id,
          amountCents: amountToDeductCents,
          currency: chosenCurrency,
        },
      });

      // Part 3 & Part 4: Qualify referral, evaluate milestones, & pay first-transaction commission if enabled
      await ReferralService.markReferralQualifiedOnPurchase(
        userId,
        amountToDeductCents,
        tx,
        revenueEvent.id
      );

      return newPurchase;
    });

    await AccountLevelService.calculateAndUpdateUserLevel(userId).catch(() => {});

    const paidBreakdownText = [
      breakdown.subscriptionCreditCents > 0
        ? `$${(breakdown.subscriptionCreditCents / 100).toFixed(2)} from Credit Balance`
        : null,
      breakdown.videoRewardsCents > 0
        ? `$${(breakdown.videoRewardsCents / 100).toFixed(2)} from Video Ad Rewards`
        : null,
      breakdown.referralCents > 0
        ? `$${(breakdown.referralCents / 100).toFixed(2)} from Referral Earnings`
        : null,
      breakdown.bonusesCents > 0
        ? `$${(breakdown.bonusesCents / 100).toFixed(2)} from Bonus Rewards`
        : null,
    ]
      .filter(Boolean)
      .join(' + ');

    await NotificationService.send({
      userId,
      eventKey: 'rewardCredited',
      title: isUpgrade ? `Upgraded to ${pkg.name} Plan!` : `${pkg.name} Lifetime Plan Activated`,
      message: isUpgrade
        ? `You upgraded from ${previousPackageName} to ${pkg.name} (${paidBreakdownText || `$${(amountToDeductCents / 100).toFixed(2)}`}). Your higher-level ads are now unlocked!`
        : `Your ${pkg.name} lifetime subscription (${paidBreakdownText || `$${(pkg.priceCents / 100).toFixed(2)}`}) is now active! Watch ads and keep earning.`,
      type: 'SUCCESS',
    });

    return {
      ...purchase,
      isUpgrade,
      amountChargedCents: amountToDeductCents,
      paymentBreakdown: breakdown,
    };
  }

  // Admin package CRUD management (S8 & S9: Full A-to-Z editable package card fields)
  static async createPackage(adminId: string, data: {
    name: string;
    priceCents: number;
    videoLimit: number;
    description?: string;
    badge?: string;
    validityLabel?: string;
    levelLabel?: string;
    customRewardCents?: number | null;
    referralRateLabel?: string;
    features?: string[];
    isActive?: boolean;
  }) {
    const created = await prisma.package.create({
      data: {
        name: data.name.trim(),
        priceCents: data.priceCents,
        currency: 'USD',
        videoLimit: data.videoLimit,
        description: data.description || '',
        badge: data.badge || null,
        validityLabel: data.validityLabel?.trim() || 'Lifetime',
        levelLabel: data.levelLabel?.trim() || null,
        customRewardCents:
          data.customRewardCents !== undefined && data.customRewardCents !== null && Number(data.customRewardCents) > 0
            ? Math.round(Number(data.customRewardCents))
            : null,
        referralRateLabel: data.referralRateLabel?.trim() || null,
        features: JSON.stringify(data.features || []),
        isActive: data.isActive !== undefined ? data.isActive : true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'CREATE_PACKAGE',
        resourceType: 'Package',
        resourceId: created.id,
        details: JSON.stringify({ name: created.name, priceCents: created.priceCents, videoLimit: created.videoLimit }),
      },
    });

    return created;
  }

  static async updatePackage(adminId: string, id: string, data: Partial<{
    name: string;
    priceCents: number;
    videoLimit: number;
    description: string;
    badge: string;
    validityLabel: string;
    levelLabel: string;
    customRewardCents: number | null;
    referralRateLabel: string;
    features: string[];
    isActive: boolean;
  }>) {
    const updateData: any = { ...data, currency: 'USD' };
    if (Array.isArray(data.features)) {
      updateData.features = JSON.stringify(data.features);
    }
    if ('customRewardCents' in data) {
      updateData.customRewardCents =
        data.customRewardCents !== null && data.customRewardCents !== undefined && Number(data.customRewardCents) > 0
          ? Math.round(Number(data.customRewardCents))
          : null;
    }

    const updated = await prisma.package.update({
      where: { id },
      data: updateData,
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_PACKAGE',
        resourceType: 'Package',
        resourceId: id,
        details: JSON.stringify(data),
      },
    });

    return updated;
  }

  static async deletePackage(adminId: string, id: string) {
    const purchaseCount = await prisma.packagePurchase.count({ where: { packageId: id } });
    if (purchaseCount > 0) {
      const deactivated = await prisma.package.update({ where: { id }, data: { isActive: false } });
      await prisma.auditLog.create({
        data: {
          userId: adminId,
          action: 'DEACTIVATE_PACKAGE',
          resourceType: 'Package',
          resourceId: id,
          details: JSON.stringify({ reason: 'Existing purchases present; deactivated.' }),
        },
      });
      return deactivated;
    }

    const deleted = await prisma.package.delete({ where: { id } });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'DELETE_PACKAGE',
        resourceType: 'Package',
        resourceId: id,
        details: JSON.stringify({ name: deleted.name }),
      },
    });
    return deleted;
  }
}
