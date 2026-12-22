import prisma from '../lib/prisma.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { AccountLevelService } from './accountLevel.service.js';
import { AccountType, Currency, EntryType, LedgerTransactionType } from '../types/index.js';
import { ReferralService } from './referral.service.js';
import { DEFAULT_BONUS_SETTINGS } from './bootstrap.service.js';

export interface PackageFeatureItem {
  text: string;
  enabled: boolean;
}

export interface PackageCardConfig {
  showName: boolean;
  showBadge: boolean;
  showLevelLine: boolean;
  showPrice: boolean;
  priceSuffix: string;
  showValidity: boolean;
  validityTitle: string;
  showDailyAds: boolean;
  dailyAdsTitle: string;
  dailyAdsCustomText: string;
  showRewardPerAd: boolean;
  rewardPerAdTitle: string;
  rewardPerAdValue: string;
  showReferralCommission: boolean;
  referralCommissionTitle: string;
  showDailyBonus: boolean;
  dailyBonusTitle: string;
  showDescription: boolean;
  showFeatures: boolean;
  featureItems: PackageFeatureItem[];
  featuresCustomized?: boolean;
}

const PACKAGE_CARD_CONFIGS_KEY = 'PACKAGE_CARD_CONFIGS';

export class PackageService {
  static async getCardConfigsMap(): Promise<Record<string, Partial<PackageCardConfig>>> {
    const row = await prisma.systemSetting.findUnique({ where: { key: PACKAGE_CARD_CONFIGS_KEY } });
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static async savePackageCardConfig(packageId: string, cardConfig: Partial<PackageCardConfig>) {
    const all = await this.getCardConfigsMap();
    all[packageId] = cardConfig;
    await prisma.systemSetting.upsert({
      where: { key: PACKAGE_CARD_CONFIGS_KEY },
      update: { value: JSON.stringify(all), updatedAt: new Date() },
      create: {
        key: PACKAGE_CARD_CONFIGS_KEY,
        value: JSON.stringify(all),
        description: 'Per-package Super Admin card display controls (ON/OFF toggles, editable labels, features)',
      },
    });
    return all[packageId];
  }

  static buildResolvedCardConfig(
    pkg: any,
    rawCfg: Partial<PackageCardConfig> | undefined,
    fallbackPerVideoCents: number,
    parsedFeatures: string[],
    legacyHideReward: boolean
  ): PackageCardConfig {
    const hasSaved = Boolean(rawCfg && typeof rawCfg === 'object' && Object.keys(rawCfg).length > 0);
    const defaultRewardStr = legacyHideReward ? '' : (fallbackPerVideoCents / 100).toFixed(2);

    const rewardVal =
      rawCfg && typeof rawCfg.rewardPerAdValue === 'string'
        ? rawCfg.rewardPerAdValue.trim()
        : defaultRewardStr;

    const showRewardPerAd =
      rawCfg && typeof rawCfg.showRewardPerAd === 'boolean'
        ? rawCfg.showRewardPerAd && rewardVal.length > 0
        : !legacyHideReward && rewardVal.length > 0;

    let featureItems: PackageFeatureItem[] = [];
    if (rawCfg && Array.isArray(rawCfg.featureItems)) {
      featureItems = rawCfg.featureItems
        .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
        .map((item) => ({ text: item.text.trim(), enabled: item.enabled !== false }));
    } else if (parsedFeatures.length > 0) {
      featureItems = parsedFeatures.map((text) => ({ text, enabled: true }));
    }

    return {
      showName: rawCfg?.showName !== false,
      showBadge:
        typeof rawCfg?.showBadge === 'boolean'
          ? rawCfg.showBadge
          : Boolean(pkg.badge || pkg.name === 'Premium'),
      showLevelLine: rawCfg?.showLevelLine !== false,
      showPrice: rawCfg?.showPrice !== false,
      priceSuffix:
        typeof rawCfg?.priceSuffix === 'string' ? rawCfg.priceSuffix : 'one-time',
      showValidity: rawCfg?.showValidity !== false,
      validityTitle:
        typeof rawCfg?.validityTitle === 'string' && rawCfg.validityTitle.trim()
          ? rawCfg.validityTitle.trim()
          : 'Validity',
      showDailyAds: rawCfg?.showDailyAds !== false,
      dailyAdsTitle:
        typeof rawCfg?.dailyAdsTitle === 'string' && rawCfg.dailyAdsTitle.trim()
          ? rawCfg.dailyAdsTitle.trim()
          : 'Daily Ads Access',
      dailyAdsCustomText:
        typeof rawCfg?.dailyAdsCustomText === 'string' ? rawCfg.dailyAdsCustomText.trim() : '',
      showRewardPerAd,
      rewardPerAdTitle:
        typeof rawCfg?.rewardPerAdTitle === 'string' && rawCfg.rewardPerAdTitle.trim()
          ? rawCfg.rewardPerAdTitle.trim()
          : 'Reward per Ad',
      rewardPerAdValue: rewardVal,
      showReferralCommission: rawCfg?.showReferralCommission !== false,
      referralCommissionTitle:
        typeof rawCfg?.referralCommissionTitle === 'string' && rawCfg.referralCommissionTitle.trim()
          ? rawCfg.referralCommissionTitle.trim()
          : 'Referral Commission',
      showDailyBonus:
        typeof rawCfg?.showDailyBonus === 'boolean'
          ? rawCfg.showDailyBonus
          : Number(pkg.dailyBonusPercent ?? 0) > 0,
      dailyBonusTitle:
        typeof rawCfg?.dailyBonusTitle === 'string' && rawCfg.dailyBonusTitle.trim()
          ? rawCfg.dailyBonusTitle.trim()
          : 'Daily Bonus',
      showDescription:
        typeof rawCfg?.showDescription === 'boolean'
          ? rawCfg.showDescription
          : Boolean(pkg.description && String(pkg.description).trim().length > 0),
      showFeatures: rawCfg?.showFeatures !== false,
      featureItems,
      featuresCustomized: Boolean(rawCfg?.featuresCustomized || hasSaved),
    };
  }

  static async getAllPackages(onlyActive = true, userId?: string) {
    const [packages, bonusRow, refConfig, activePurchase, publishedVideos, cardConfigsMap] = await Promise.all([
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
      this.getCardConfigsMap(),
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
      const hideRewardPerAd = typeof customReward === 'number' && customReward < 0;
      const perVideoRewardCents =
        typeof customReward === 'number' && customReward > 0 ? customReward : computedRewardCents;

      const isCurrentPlan = Boolean(activePurchase && activePurchase.packageId === pkg.id);
      const isOwnedOrLower = Boolean(activePurchase && pkg.priceCents <= currentPriceCents);
      const isUpgrade = Boolean(activePurchase && pkg.priceCents > currentPriceCents);
      const upgradeDiffCents = isUpgrade ? Math.max(0, pkg.priceCents - currentPriceCents) : pkg.priceCents;

      const ratesObj = refConfig?.commissionRates || {};
      const allRateNums = Object.values(ratesObj)
        .map((v: any) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0);
      const minRate = allRateNums.length > 0 ? Math.min(...allRateNums) : 5;
      const maxRate = allRateNums.length > 0 ? Math.max(...allRateNums) : 15;
      const dynamicReferralRange = minRate === maxRate ? `${minRate}%` : `${minRate}%–${maxRate}%`;
      let parsedFeatures: string[] = [];
      try {
        const arr = JSON.parse(pkg.features || '[]');
        if (Array.isArray(arr)) parsedFeatures = arr.filter((x) => typeof x === 'string' && x.trim().length > 0);
      } catch {}
      let parsedVideoRewardPercents: Record<string, number> = {};
      try {
        const obj = JSON.parse((pkg as any).videoRewardPercents || '{}');
        if (obj && typeof obj === 'object') parsedVideoRewardPercents = obj;
      } catch {}

      // Item #6: If Super Admin configured per-video % of package price for this plan, derive display reward from it
      const configuredPctVals = Object.values(parsedVideoRewardPercents)
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0);
      const effectivePerVideoCents =
        configuredPctVals.length > 0
          ? Math.max(1, Math.round((pkg.priceCents * configuredPctVals[0]) / 100))
          : perVideoRewardCents;

      const resolvedCardConfig = this.buildResolvedCardConfig(
        pkg,
        cardConfigsMap[pkg.id],
        effectivePerVideoCents,
        parsedFeatures,
        hideRewardPerAd
      );

      // Derive display perVideoRewardCents strictly from cardConfig (when OFF or cleared -> null, NEVER auto-filled!)
      let displayPerVideoCents: number | null = null;
      if (resolvedCardConfig.showRewardPerAd && resolvedCardConfig.rewardPerAdValue) {
        const cleanedNum = Number(resolvedCardConfig.rewardPerAdValue.replace(/[^0-9.]/g, ''));
        if (Number.isFinite(cleanedNum) && cleanedNum > 0) {
          displayPerVideoCents = Math.round(cleanedNum * 100);
        }
      }

      const enabledFeaturesList = resolvedCardConfig.showFeatures
        ? resolvedCardConfig.featureItems.filter((f) => f.enabled).map((f) => f.text)
        : [];

      return {
        ...pkg,
        levelKey,
        levelLabel: (pkg as any).levelLabel || levelKey.replace('_', ' '),
        validityLabel: (pkg as any).validityLabel || 'Lifetime',
        dailyBonusPercent: Number((pkg as any).dailyBonusPercent ?? 0),
        videoRewardPercentsMap: parsedVideoRewardPercents,
        cardConfig: resolvedCardConfig,
        hideRewardPerAd: !resolvedCardConfig.showRewardPerAd,
        isLifetime: true,
        perVideoRewardCents: displayPerVideoCents,
        // S9: Honor the Admin's exact configured videoLimit (e.g. 15 ads shows 15 ads, never capped at 10!)
        unlockedAdsCount: pkg.videoLimit,
        // Item #9: Always sync commission range with Admin position-rate table unless custom non-legacy label set
        referralRateRange:
          (pkg as any).referralRateLabel && (pkg as any).referralRateLabel !== '5%–15%'
            ? (pkg as any).referralRateLabel
            : dynamicReferralRange,
        featuresList: enabledFeaturesList,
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

      // Item #8: Determine how much of this purchase was paid with admin-given Credit/Bonus vs member's own deposits/earnings
      const buyerRecord = await tx.user.findUnique({
        where: { id: userId },
        select: { adminCreditCents: true, adminBonusCents: true },
      });
      const currentAdminCredit = Math.max(0, buyerRecord?.adminCreditCents ?? 0);
      const currentAdminBonus = Math.max(0, buyerRecord?.adminBonusCents ?? 0);

      // Own deposited credit in USER_AVAILABLE = total minus admin-given credit
      const ownDepositCreditBefore = Math.max(0, subAccount.balanceCents - currentAdminCredit);
      const subFromOwn = Math.min(breakdown.subscriptionCreditCents, ownDepositCreditBefore);
      const subFromAdmin = Math.max(0, breakdown.subscriptionCreditCents - subFromOwn);

      // Own earned bonuses in USER_OTHER_REWARDS = total minus admin-given bonus
      const ownBonusBefore = Math.max(0, bonusAccount.balanceCents - currentAdminBonus);
      const bonusFromOwn = Math.min(breakdown.bonusesCents, ownBonusBefore);
      const bonusFromAdmin = Math.max(0, breakdown.bonusesCents - bonusFromOwn);

      const paidFromAdminCreditCents = subFromAdmin + bonusFromAdmin;
      const paidFromOwnFundsCents = Math.max(0, amountToDeductCents - paidFromAdminCreditCents);

      if (subFromAdmin > 0 || bonusFromAdmin > 0) {
        await tx.user.update({
          where: { id: userId },
          data: {
            adminCreditCents: Math.max(0, currentAdminCredit - subFromAdmin),
            adminBonusCents: Math.max(0, currentAdminBonus - bonusFromAdmin),
          },
        });
      }

      // Mark previous active package as UPGRADED
      if (isUpgrade && activePurchase) {
        await tx.packagePurchase.update({
          where: { id: activePurchase.id },
          data: { status: 'UPGRADED' },
        });
      }

      const priorPurchaseCount = await tx.packagePurchase.count({ where: { userId } });
      const purchaseNumber = priorPurchaseCount + 1;

      const newPurchase = await tx.packagePurchase.create({
        data: {
          userId,
          packageId: pkg.id,
          packageName: pkg.name,
          priceCentsPaid: pkg.priceCents, // Record full tier value so future upgrades compute difference accurately
          paidFromAdminCreditCents,
          paidFromOwnFundsCents,
          purchaseNumber,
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

      // Item #8 & #45: Qualify referral, evaluate milestones, & pay sponsor commission ONLY on own-funded portion (1st/2nd/3rd purchase)
      await ReferralService.markReferralQualifiedOnPurchase(
        userId,
        amountToDeductCents,
        tx,
        revenueEvent.id,
        {
          ownFundsCents: paidFromOwnFundsCents,
          adminFundedCents: paidFromAdminCreditCents,
          purchaseNumber,
        }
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

    // If this user's sponsor has an active Downgrade Recovery Task, check if this purchase completes it & auto-restores their package!
    try {
      const { AutomationService } = await import('./automation.service.js');
      await AutomationService.checkAndCompleteDowngradeRecoveryTask(userId);
    } catch {}

    return {
      ...purchase,
      isUpgrade,
      amountChargedCents: amountToDeductCents,
      paymentBreakdown: breakdown,
    };
  }

  // Admin package CRUD management (S8 & S9 + Full Per-Section Card Display Control)
  static async createPackage(adminId: string, data: {
    name: string;
    priceCents: number;
    videoLimit: number;
    description?: string;
    badge?: string;
    validityLabel?: string;
    levelLabel?: string;
    customRewardCents?: number | null;
    dailyBonusPercent?: number;
    videoRewardPercents?: Record<string, number>;
    referralRateLabel?: string;
    features?: string[];
    cardConfig?: Partial<PackageCardConfig>;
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
          data.customRewardCents === -1
            ? -1
            : data.customRewardCents !== undefined && data.customRewardCents !== null && Number(data.customRewardCents) > 0
            ? Math.round(Number(data.customRewardCents))
            : null,
        dailyBonusPercent: Math.max(0, Number(data.dailyBonusPercent ?? 0) || 0),
        videoRewardPercents: data.videoRewardPercents ? JSON.stringify(data.videoRewardPercents) : null,
        referralRateLabel: data.referralRateLabel?.trim() || null,
        features: JSON.stringify(data.features || []),
        isActive: data.isActive !== undefined ? data.isActive : true,
      },
    });

    if (data.cardConfig && typeof data.cardConfig === 'object') {
      await this.savePackageCardConfig(created.id, {
        ...data.cardConfig,
        featuresCustomized: true,
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'CREATE_PACKAGE',
        resourceType: 'Package',
        resourceId: created.id,
        details: JSON.stringify({ name: created.name, priceCents: created.priceCents, videoLimit: created.videoLimit, dailyBonusPercent: created.dailyBonusPercent }),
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
    dailyBonusPercent: number;
    videoRewardPercents: Record<string, number>;
    referralRateLabel: string;
    features: string[];
    cardConfig: Partial<PackageCardConfig>;
    hideRewardPerAd: boolean;
    isActive: boolean;
  }>) {
    const { cardConfig, hideRewardPerAd: _unusedHide, ...rest } = data as any;
    const updateData: any = { ...rest, currency: 'USD' };
    if (Array.isArray(data.features)) {
      updateData.features = JSON.stringify(data.features);
    }
    if ('customRewardCents' in data) {
      updateData.customRewardCents =
        data.customRewardCents === -1
          ? -1
          : data.customRewardCents !== null && data.customRewardCents !== undefined && Number(data.customRewardCents) > 0
          ? Math.round(Number(data.customRewardCents))
          : null;
    }
    if ('dailyBonusPercent' in data) {
      updateData.dailyBonusPercent = Math.max(0, Number(data.dailyBonusPercent ?? 0) || 0);
    }
    if (data.videoRewardPercents && typeof data.videoRewardPercents === 'object') {
      updateData.videoRewardPercents = JSON.stringify(data.videoRewardPercents);
    }

    const updated = await prisma.package.update({
      where: { id },
      data: updateData,
    });

    if (cardConfig && typeof cardConfig === 'object') {
      await this.savePackageCardConfig(id, {
        ...cardConfig,
        featuresCustomized: true,
      });
    } else if ('customRewardCents' in data) {
      // Keep cardConfig synced if legacy API call toggled customRewardCents (-1 / null / >0)
      const all = await this.getCardConfigsMap();
      if (all[id]) {
        all[id] = {
          ...all[id],
          showRewardPerAd: data.customRewardCents !== -1,
          ...(data.customRewardCents === -1
            ? { rewardPerAdValue: '' }
            : typeof data.customRewardCents === 'number' && data.customRewardCents > 0
            ? { rewardPerAdValue: (data.customRewardCents / 100).toFixed(2) }
            : {}),
        };
        await this.savePackageCardConfig(id, all[id]);
      }
    }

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

  /** Item #6: Super Admin-only per-plan, per-video reward % matrix update */
  static async updateVideoRewardMatrix(
    superAdminId: string,
    matrix: Record<string, Record<string, number>>
  ) {
    const results: any[] = [];
    for (const [packageId, videoMap] of Object.entries(matrix || {})) {
      if (!videoMap || typeof videoMap !== 'object') continue;
      const sanitized: Record<string, number> = {};
      for (const [vidId, pct] of Object.entries(videoMap)) {
        const num = Number(pct);
        if (Number.isFinite(num) && num >= 0 && num <= 100) {
          sanitized[vidId] = num;
        }
      }
      const updated = await prisma.package.update({
        where: { id: packageId },
        data: { videoRewardPercents: JSON.stringify(sanitized) },
        select: { id: true, name: true, priceCents: true, videoRewardPercents: true },
      }).catch(() => null);
      if (updated) results.push(updated);
    }

    await prisma.auditLog.create({
      data: {
        userId: superAdminId,
        action: 'UPDATE_VIDEO_REWARD_MATRIX',
        resourceType: 'Package',
        details: JSON.stringify({ updatedPlans: results.length }),
      },
    });

    return results;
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

  /**
   * Item #5 (Final Fix): Per-Package Daily Bonus % Settlement — preserves bonus even if a member upgrades the same day!
   * Includes BOTH currently ACTIVE purchases AND purchases UPGRADED during today's 24h cycle so early same-day upgrades
   * NEVER lose the daily bonus earned on the initial package. Strictly idempotent per (userId, packageId, cycleKey).
   */
  static async settlePackageDailyBonuses(adminId?: string) {
    const resetHour = await AccountLevelService.getDailyResetHour();
    const cycle = AccountLevelService.getDailyWindow(resetHour);

    const eligiblePurchases = await prisma.packagePurchase.findMany({
      where: {
        OR: [
          { status: 'ACTIVE' },
          {
            status: 'UPGRADED',
            purchasedAt: { gte: cycle.windowStart, lt: cycle.windowEnd },
          },
        ],
        user: { status: 'ACTIVE' },
        package: { dailyBonusPercent: { gt: 0 } },
      },
      include: {
        package: true,
        user: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { purchasedAt: 'asc' },
    });

    let settledCount = 0;
    let totalCreditedCents = 0;
    const processedUserPkgKeys = new Set<string>();

    for (const p of eligiblePurchases) {
      const dedupKey = `${p.userId}:${p.packageId}`;
      if (processedUserPkgKeys.has(dedupKey)) continue;
      processedUserPkgKeys.add(dedupKey);

      const pct = Number((p.package as any)?.dailyBonusPercent ?? 0);
      if (pct <= 0) continue;
      const bonusCents = Math.max(1, Math.round((p.package.priceCents * pct) / 100));
      const ref = `PKG-DAILY-${cycle.cycleKey}-${p.userId.slice(0, 8)}-${p.packageId.slice(0, 8)}`;
      const legacyRef = `PKG-DAILY-${cycle.cycleKey}-${p.userId.slice(0, 8)}`;

      const existing = await prisma.ledgerTransaction.findFirst({
        where: {
          OR: [
            { reference: ref },
            ...(p.status === 'ACTIVE' ? [{ reference: legacyRef }] : []),
          ],
        },
      });
      if (existing) continue;

      await prisma.$transaction(async (tx) => {
        const userBonusAcc = await LedgerService.getOrCreateAccount(
          tx,
          AccountType.USER_OTHER_REWARDS,
          Currency.USD,
          p.userId
        );
        const sysExpenseAcc = await LedgerService.getOrCreateAccount(
          tx,
          AccountType.SYSTEM_EXPENSE_REWARDS,
          Currency.USD,
          null
        );

        await LedgerService.postTransaction(
          {
            reference: ref,
            transactionType: LedgerTransactionType.DAILY_BONUS,
            currency: Currency.USD,
            description: `Daily Package Bonus (${pct}% of ${p.package.name} $${(p.package.priceCents / 100).toFixed(2)}): +$${(bonusCents / 100).toFixed(2)} USD`,
            postedById: adminId || 'SYSTEM',
            entries: [
              { accountId: sysExpenseAcc.id, entryType: EntryType.DEBIT, amountCents: bonusCents },
              { accountId: userBonusAcc.id, entryType: EntryType.CREDIT, amountCents: bonusCents },
            ],
          },
          tx
        );
      });

      await NotificationService.send({
        userId: p.userId,
        eventKey: 'rewardCredited',
        title: `Daily Package Bonus Credited (+$${(bonusCents / 100).toFixed(2)})`,
        message: `Your ${p.package.name} plan's ${pct}% daily bonus of $${(bonusCents / 100).toFixed(2)} USD has been credited to My Earnings.`,
        type: 'SUCCESS',
      }).catch(() => {});

      settledCount++;
      totalCreditedCents += bonusCents;
    }

    return {
      cycleKey: cycle.cycleKey,
      settledCount,
      totalCreditedCents,
      totalDistributedCents: totalCreditedCents,
      totalCreditedUSD: (totalCreditedCents / 100).toFixed(2),
    };
  }

  /**
   * Item #19 & Client Update: Super Admin & Admin package activation / upgrade / downgrade!
   * Supports BOTH upgrading (e.g. $500 -> $3,000) AND downgrading (e.g. $500 -> $50),
   * updates accountLevel accurately (including downward), records full AuditLog with direction,
   * and notifies the member.
   */
  static async adminActivatePackageForUser(
    adminId: string,
    targetUserId: string,
    packageId: string,
    downgradeTaskInput?: {
      enabled?: boolean;
      codeMode?: 'OWN_CODE' | 'TASK_CODE';
      requiredPackages?: Array<{ packageId: string; count: number }>;
      customMessage?: string;
    }
  ) {
    const [targetUser, pkg, allPackages, priorActive] = await Promise.all([
      prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, fullName: true, email: true, role: true, status: true, accountLevel: true, referralCode: true },
      }),
      prisma.package.findUnique({ where: { id: packageId } }),
      prisma.package.findMany({ orderBy: [{ priceCents: 'asc' }, { createdAt: 'asc' }] }),
      prisma.packagePurchase.findFirst({
        where: { userId: targetUserId, status: 'ACTIVE' },
        orderBy: { purchasedAt: 'desc' },
        include: { package: true },
      }),
    ]);

    if (!targetUser) {
      throw { statusCode: 404, code: 'USER_NOT_FOUND', message: 'Member account not found.' };
    }
    if (!pkg || !pkg.isActive) {
      throw { statusCode: 404, code: 'PACKAGE_NOT_FOUND', message: 'Selected package is inactive or not found.' };
    }

    const prevPriceCents = priorActive?.package?.priceCents ?? priorActive?.priceCentsPaid ?? 0;
    const direction: 'UPGRADE' | 'DOWNGRADE' | 'ACTIVATE' = !priorActive
      ? 'ACTIVATE'
      : pkg.priceCents < prevPriceCents
      ? 'DOWNGRADE'
      : pkg.priceCents > prevPriceCents
      ? 'UPGRADE'
      : 'ACTIVATE';

    const targetLevel = AccountLevelService.mapPackageToLevel(pkg.name, allPackages);

    const createdPurchase = await prisma.$transaction(async (tx) => {
      if (priorActive) {
        await tx.packagePurchase.updateMany({
          where: { userId: targetUserId, status: 'ACTIVE' },
          data: { status: direction === 'DOWNGRADE' ? 'DOWNGRADED' : 'UPGRADED' },
        });
      }

      const priorCount = await tx.packagePurchase.count({ where: { userId: targetUserId } });
      const purchase = await tx.packagePurchase.create({
        data: {
          userId: targetUserId,
          packageId: pkg.id,
          packageName: pkg.name,
          priceCentsPaid: pkg.priceCents,
          paidFromAdminCreditCents: pkg.priceCents,
          paidFromOwnFundsCents: 0,
          purchaseNumber: priorCount + 1,
          currency: 'USD',
          videoLimitGranted: pkg.videoLimit,
          status: 'ACTIVE',
          expiresAt: null,
        },
        include: { package: true },
      });

      // Explicitly set accountLevel to match the newly assigned plan (supports both Upgrade & Downgrade!)
      await tx.user.update({
        where: { id: targetUserId },
        data: { accountLevel: targetLevel },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: direction === 'DOWNGRADE' ? 'ADMIN_DOWNGRADE_PACKAGE' : direction === 'UPGRADE' ? 'ADMIN_UPGRADE_PACKAGE' : 'ADMIN_ACTIVATE_PACKAGE',
          resourceType: 'PackagePurchase',
          resourceId: purchase.id,
          details: JSON.stringify({
            direction,
            targetUserId,
            targetUserName: targetUser.fullName,
            fromPackageId: priorActive?.packageId || null,
            fromPackageName: priorActive?.packageName || null,
            fromPriceCents: prevPriceCents,
            fromAccountLevel: targetUser.accountLevel,
            toPackageId: pkg.id,
            toPackageName: pkg.name,
            toPriceCents: pkg.priceCents,
            toAccountLevel: targetLevel,
          }),
        },
      });

      return purchase;
    });

    // Optional Package Downgrade Recovery Task (either plain downgrade OR downgrade + auto-restore task)
    let createdTask: any = null;
    try {
      const { AutomationService } = await import('./automation.service.js');
      if (
        direction === 'DOWNGRADE' &&
        priorActive &&
        downgradeTaskInput?.enabled &&
        Array.isArray(downgradeTaskInput.requiredPackages) &&
        downgradeTaskInput.requiredPackages.length > 0
      ) {
        createdTask = await AutomationService.createDowngradeRecoveryTask({
          adminId,
          userId: targetUserId,
          userOwnReferralCode: targetUser.referralCode,
          restorePackage: {
            id: priorActive.packageId,
            name: priorActive.package?.name || priorActive.packageName,
            priceCents: prevPriceCents,
          },
          downgradedToPackage: {
            id: pkg.id,
            name: pkg.name,
          },
          codeMode: downgradeTaskInput.codeMode === 'TASK_CODE' ? 'TASK_CODE' : 'OWN_CODE',
          requiredPackages: downgradeTaskInput.requiredPackages,
          customMessage: downgradeTaskInput.customMessage,
        });
      } else {
        await AutomationService.cancelDowngradeRecoveryTask(targetUserId);
      }

      // Also check if activating this package completes the sponsor's active downgrade recovery task!
      await AutomationService.checkAndCompleteDowngradeRecoveryTask(targetUserId);
    } catch {}

    const notifTitle =
      direction === 'DOWNGRADE'
        ? createdTask
          ? `Plan Downgraded to ${pkg.name} — Recovery Task Assigned`
          : `Plan Updated to ${pkg.name}`
        : direction === 'UPGRADE'
        ? `Plan Upgraded to ${pkg.name}`
        : `${pkg.name} Plan Activated`;
    const notifMessage =
      direction === 'DOWNGRADE'
        ? createdTask
          ? `Your plan was updated from ${priorActive?.packageName || 'previous plan'} to ${pkg.name}. ${createdTask.customMessage} (Code: ${createdTask.taskReferralCode})`
          : `Administration has updated your active plan from ${priorActive?.packageName || 'previous plan'} to ${pkg.name}.`
        : direction === 'UPGRADE'
        ? `Administration has upgraded your active plan from ${priorActive?.packageName || 'previous plan'} to ${pkg.name}.`
        : `Administration has activated the ${pkg.name} lifetime plan on your account. Your ads are now unlocked!`;

    await NotificationService.send({
      userId: targetUserId,
      eventKey: 'rewardCredited',
      title: notifTitle,
      message: notifMessage,
      type: direction === 'DOWNGRADE' ? 'INFO' : 'SUCCESS',
    }).catch(() => {});

    return { ...createdPurchase, direction, accountLevel: targetLevel, downgradeTask: createdTask };
  }
}
