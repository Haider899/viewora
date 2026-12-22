import crypto from 'crypto';
import prisma from '../lib/prisma.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { ReferralService } from './referral.service.js';
import { VideoService } from './video.service.js';
import { AccountType, Currency, EntryType, LedgerTransactionType } from '../types/index.js';
import { env } from '../config/env.js';

const AUTO_COLLECTOR_CONFIG_KEY = 'AUTO_COLLECTOR_CONFIG';
const AUTO_COLLECTOR_USERS_KEY = 'AUTO_COLLECTOR_USERS';
const REWARD_DECAY_RULES_KEY = 'REWARD_DECAY_RULES';
const DOWNGRADE_RECOVERY_TASKS_KEY = 'DOWNGRADE_RECOVERY_TASKS';
const DOWNGRADE_TASK_SIGNUPS_KEY = 'DOWNGRADE_TASK_SIGNUPS';

export interface DowngradeRequiredPackage {
  packageId: string;
  packageName: string;
  priceCents: number;
  count: number;
}

export interface DowngradeRecoveryTask {
  id: string;
  userId: string;
  restorePackageId: string;
  restorePackageName: string;
  restorePriceCents: number;
  downgradedToPackageId: string;
  downgradedToPackageName: string;
  codeMode: 'OWN_CODE' | 'TASK_CODE';
  taskReferralCode: string;
  requiredPackages: DowngradeRequiredPackage[];
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  customMessage: string;
  createdByAdminId: string;
  createdAt: string;
  completedAt?: string | null;
}

export interface RewardDecayRule {
  id: string;
  name: string;
  enabled: boolean;
  targetScope: 'ALL_EXISTING' | 'ALL_NEW' | 'ALL_BOTH' | 'SELECTED_USERS';
  selectedUserIds: string[];
  afterDays: number;
  mode: 'FLAT_PACKAGE_PERCENT' | 'PER_VIDEO_PERCENT';
  flatPackagePercent: number;
  perVideoPercents: Record<string, number>;
  taskEnabled: boolean;
  taskRequiredReferrals: number;
  taskMinPackageUSD: number;
  taskMessage: string;
  createdAt: string;
}

export interface EvaluatedRewardRule {
  rule: RewardDecayRule;
  daysElapsed: number;
  daysRemaining: number;
  isReduced: boolean;
  taskCompleted: boolean;
  taskProgress: {
    enabled: boolean;
    completed: number;
    required: number;
    minPackageUSD: number;
    message: string;
  } | null;
}

export class AutomationService {
  /* =========================================================================
     1. AUTO $$ COLLECTOR (Super Admin Master Switch + Member Opt-in + Runner)
     ========================================================================= */
  static async getAutoCollectorConfig(): Promise<{ enabled: boolean }> {
    const row = await prisma.systemSetting.findUnique({ where: { key: AUTO_COLLECTOR_CONFIG_KEY } });
    if (!row) return { enabled: false };
    try {
      const parsed = JSON.parse(row.value);
      return { enabled: Boolean(parsed?.enabled) };
    } catch {
      return { enabled: false };
    }
  }

  static async updateAutoCollectorConfig(adminId: string, enabled: boolean) {
    const next = { enabled: Boolean(enabled) };
    await prisma.systemSetting.upsert({
      where: { key: AUTO_COLLECTOR_CONFIG_KEY },
      update: { value: JSON.stringify(next), updatedAt: new Date() },
      create: {
        key: AUTO_COLLECTOR_CONFIG_KEY,
        value: JSON.stringify(next),
        description: 'Super Admin master switch for Member Auto $$ Collector',
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_AUTO_COLLECTOR_CONFIG',
        resourceType: 'SystemSetting',
        resourceId: AUTO_COLLECTOR_CONFIG_KEY,
        details: JSON.stringify(next),
      },
    }).catch(() => {});
    return next;
  }

  private static async getAutoCollectorUsersMap(): Promise<
    Record<string, { enabled: boolean; enabledAt: string; lastCollectedCycle?: string }>
  > {
    const row = await prisma.systemSetting.findUnique({ where: { key: AUTO_COLLECTOR_USERS_KEY } });
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private static async saveAutoCollectorUsersMap(
    map: Record<string, { enabled: boolean; enabledAt: string; lastCollectedCycle?: string }>
  ) {
    await prisma.systemSetting.upsert({
      where: { key: AUTO_COLLECTOR_USERS_KEY },
      update: { value: JSON.stringify(map), updatedAt: new Date() },
      create: {
        key: AUTO_COLLECTOR_USERS_KEY,
        value: JSON.stringify(map),
        description: 'Member opt-in map for Auto $$ Collector',
      },
    });
  }

  static async getUserAutoCollectorStatus(userId: string) {
    const [cfg, usersMap, activePurchase] = await Promise.all([
      this.getAutoCollectorConfig(),
      this.getAutoCollectorUsersMap(),
      prisma.packagePurchase.findFirst({ where: { userId, status: 'ACTIVE' }, select: { id: true } }),
    ]);
    const hasActivePackage = Boolean(activePurchase);
    const entry = usersMap[userId];
    return {
      globalEnabled: cfg.enabled,
      hasActivePackage,
      userEnabled: cfg.enabled && hasActivePackage ? Boolean(entry?.enabled) : false,
      lastCollectedCycle: entry?.lastCollectedCycle || null,
    };
  }

  static async setUserAutoCollector(userId: string, enabled: boolean) {
    const cfg = await this.getAutoCollectorConfig();
    if (!cfg.enabled) {
      throw {
        statusCode: 400,
        code: 'AUTO_COLLECTOR_DISABLED',
        message: 'Auto $$ Collector is currently disabled by administration.',
      };
    }

    // Item #10(d): Auto Collector is strictly for members who have an ACTIVE package!
    if (enabled) {
      const activePurchase = await prisma.packagePurchase.findFirst({
        where: { userId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!activePurchase) {
        throw {
          statusCode: 400,
          code: 'NO_ACTIVE_PACKAGE',
          message: 'Please activate a package first. Auto $$ Collector is only available for members with an active package.',
        };
      }
    }

    const usersMap = await this.getAutoCollectorUsersMap();
    usersMap[userId] = {
      enabled: Boolean(enabled),
      enabledAt: usersMap[userId]?.enabledAt || new Date().toISOString(),
      lastCollectedCycle: usersMap[userId]?.lastCollectedCycle,
    };
    await this.saveAutoCollectorUsersMap(usersMap);

    let collectionResult = { collectedCount: 0, totalCreditedCents: 0 };
    if (enabled) {
      collectionResult = await this.collectDailyVideoRewardsForUser(userId);
    }

    return {
      globalEnabled: true,
      userEnabled: Boolean(enabled),
      ...collectionResult,
      collectedNow: collectionResult,
    };
  }

  static async collectDailyVideoRewardsForUser(userId: string): Promise<{
    collectedCount: number;
    totalCreditedCents: number;
  }> {
    if (!env.ENABLE_REWARDS) return { collectedCount: 0, totalCreditedCents: 0 };
    const cfg = await this.getAutoCollectorConfig();
    if (!cfg.enabled) return { collectedCount: 0, totalCreditedCents: 0 };

    const bonusSetting = await prisma.systemSetting.findUnique({ where: { key: 'BONUS_SETTINGS' } });
    if (bonusSetting) {
      try {
        const parsed = JSON.parse(bonusSetting.value);
        if (parsed?.videoBonus?.enabled === false) {
          return { collectedCount: 0, totalCreditedCents: 0 };
        }
      } catch {}
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') return { collectedCount: 0, totalCreditedCents: 0 };

    const activePurchase = await prisma.packagePurchase.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { purchasedAt: 'desc' },
      include: { package: true },
    });
    if (!activePurchase) return { collectedCount: 0, totalCreditedCents: 0 };

    const cycle = await VideoService.getCurrentCycleInfo();
    const dailyLimit = activePurchase.package?.videoLimit ?? activePurchase.videoLimitGranted ?? 0;
    const videos = await VideoService.getVideos(userId);

    const alreadyClaimedCount = videos.filter((v: any) => v.hasClaimedReward).length;
    let remainingSlots = dailyLimit > 0 ? Math.max(0, dailyLimit - alreadyClaimedCount) : videos.length;
    if (remainingSlots <= 0) return { collectedCount: 0, totalCreditedCents: 0 };

    const eligible = videos
      .filter((v: any) => v.hasAccess && v.rewardEligible && !v.hasClaimedReward && (v.rewardAmountCents || 0) > 0)
      .slice(0, remainingSlots);

    let collectedCount = 0;
    let totalCreditedCents = 0;

    for (const vid of eligible) {
      // Strictly verify idempotency per (userId, videoId, cycleKey)
      const existingClaim = await prisma.rewardClaim.findFirst({
        where: {
          userId,
          videoId: vid.id,
          OR: [
            { cycleKey: cycle.cycleKey },
            { claimedAt: { gte: cycle.windowStart, lt: cycle.windowEnd } },
          ],
        },
        select: { id: true },
      });
      if (existingClaim) continue;

      const rewardCents = Math.max(0, Math.round(vid.rewardAmountCents || 0));
      if (rewardCents <= 0) continue;

      const claim = await prisma.$transaction(async (tx) => {
        const sessionToken = `AUTO-${crypto.randomBytes(10).toString('hex')}`;
        const sess = await tx.videoSession.create({
          data: {
            userId,
            videoId: vid.id,
            sessionToken,
            watchSeconds: vid.durationSeconds || 30,
            completed: true,
            completedAt: new Date(),
          },
        });

        const userRewardAcc = await LedgerService.getOrCreateAccount(
          tx,
          AccountType.USER_VIDEO_REWARDS,
          Currency.USD,
          userId
        );
        const sysExpenseAcc = await LedgerService.getOrCreateAccount(
          tx,
          AccountType.SYSTEM_EXPENSE_REWARDS,
          Currency.USD,
          null
        );

        const ref = `AUTO-VID-${userId.slice(0, 6)}-${vid.id.slice(0, 6)}-${Date.now()}`;
        await LedgerService.postTransaction(
          {
            reference: ref,
            transactionType: LedgerTransactionType.REWARD_CREDIT,
            currency: Currency.USD,
            description: `Auto $$ Collector reward: ${vid.title}`,
            entries: [
              { accountId: sysExpenseAcc.id, entryType: EntryType.DEBIT, amountCents: rewardCents },
              { accountId: userRewardAcc.id, entryType: EntryType.CREDIT, amountCents: rewardCents },
            ],
          },
          tx
        );

        return await tx.rewardClaim.create({
          data: {
            userId,
            videoId: vid.id,
            videoSessionId: sess.id,
            amountCents: rewardCents,
            currency: 'USD',
            status: 'CLAIMED',
            cycleKey: cycle.cycleKey,
          },
        });
      });

      collectedCount++;
      totalCreditedCents += rewardCents;

      // Preserve instant sponsor commission on video rewards!
      await ReferralService.creditInstantVideoRewardCommission(
        userId,
        rewardCents,
        claim.id,
        vid.title
      ).catch(() => {});
    }

    if (collectedCount > 0) {
      const usersMap = await this.getAutoCollectorUsersMap();
      if (usersMap[userId]) {
        usersMap[userId].lastCollectedCycle = cycle.cycleKey;
        await this.saveAutoCollectorUsersMap(usersMap);
      }

      await NotificationService.send({
        userId,
        eventKey: 'rewardCredited',
        title: `Auto $$ Collector Credited (+$${(totalCreditedCents / 100).toFixed(2)})`,
        message: `Auto $$ Collector automatically credited ${collectedCount} daily ad reward${collectedCount === 1 ? '' : 's'} totaling $${(totalCreditedCents / 100).toFixed(2)} USD to your Video Ad Rewards.`,
        type: 'SUCCESS',
      }).catch(() => {});
    }

    return { collectedCount, totalCreditedCents };
  }

  static async runAutoCollectorBatch() {
    const cfg = await this.getAutoCollectorConfig();
    if (!cfg.enabled) return { processedUsers: 0, totalCollected: 0, totalCreditedCents: 0 };

    const usersMap = await this.getAutoCollectorUsersMap();
    const optedInIds = Object.entries(usersMap)
      .filter(([, v]) => Boolean(v?.enabled))
      .map(([uid]) => uid);

    let processedUsers = 0;
    let totalCollected = 0;
    let totalCreditedCents = 0;

    for (const uid of optedInIds) {
      try {
        const res = await this.collectDailyVideoRewardsForUser(uid);
        if (res.collectedCount > 0) {
          processedUsers++;
          totalCollected += res.collectedCount;
          totalCreditedCents += res.totalCreditedCents;
        }
      } catch {
        // isolate per-user error
      }
    }

    return { processedUsers, totalCollected, totalCreditedCents };
  }

  /* =========================================================================
     2. DYNAMIC VIDEO REWARD REDUCTION / DECAY RULES & REFERRAL RECOVERY TASKS
     ========================================================================= */
  static async getDecayRules(): Promise<RewardDecayRule[]> {
    const row = await prisma.systemSetting.findUnique({ where: { key: REWARD_DECAY_RULES_KEY } });
    if (!row) return [];
    try {
      const parsed = JSON.parse(row.value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static async saveDecayRules(adminId: string, rules: RewardDecayRule[]): Promise<RewardDecayRule[]> {
    const sanitized: RewardDecayRule[] = (Array.isArray(rules) ? rules : []).map((r) => ({
      id: r.id || `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(r.name || 'Reward Schedule Rule').trim(),
      enabled: Boolean(r.enabled),
      targetScope: ['ALL_EXISTING', 'ALL_NEW', 'ALL_BOTH', 'SELECTED_USERS'].includes(r.targetScope)
        ? r.targetScope
        : 'ALL_BOTH',
      selectedUserIds: Array.isArray(r.selectedUserIds) ? r.selectedUserIds.map(String) : [],
      afterDays: Math.max(0, Math.round(Number(r.afterDays) || 0)),
      mode: r.mode === 'PER_VIDEO_PERCENT' ? 'PER_VIDEO_PERCENT' : 'FLAT_PACKAGE_PERCENT',
      flatPackagePercent: Math.max(0, Math.min(100, Number(r.flatPackagePercent) || 0)),
      perVideoPercents:
        r.perVideoPercents && typeof r.perVideoPercents === 'object' ? r.perVideoPercents : {},
      taskEnabled: Boolean(r.taskEnabled),
      taskRequiredReferrals: Math.max(1, Math.round(Number(r.taskRequiredReferrals) || 1)),
      taskMinPackageUSD: Math.max(0, Number(r.taskMinPackageUSD) || 0),
      taskMessage:
        String(r.taskMessage || '').trim() ||
        'Bring qualifying referrals to restore your full daily video ads reward and earn referral bonuses.',
      createdAt: r.createdAt || new Date().toISOString(),
    }));

    await prisma.systemSetting.upsert({
      where: { key: REWARD_DECAY_RULES_KEY },
      update: { value: JSON.stringify(sanitized), updatedAt: new Date() },
      create: {
        key: REWARD_DECAY_RULES_KEY,
        value: JSON.stringify(sanitized),
        description: 'Super Admin dynamic post-N-days video reward rules and referral recovery tasks',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_REWARD_DECAY_RULES',
        resourceType: 'SystemSetting',
        resourceId: REWARD_DECAY_RULES_KEY,
        details: JSON.stringify({ count: sanitized.length }),
      },
    }).catch(() => {});

    return sanitized;
  }

  /**
   * Evaluates whether any enabled Super Admin reward-decay / referral-task rule applies to this user.
   * Priority: SELECTED_USERS rules are checked before global rules so per-user overrides always win!
   */
  static async evaluateUserRewardRule(userId: string): Promise<EvaluatedRewardRule | null> {
    const allRules = await this.getDecayRules();
    const activeRules = allRules.filter((r) => r.enabled);
    if (activeRules.length === 0) return null;

    const [user, earliestPurchase, earliestClaim] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, createdAt: true },
      }),
      prisma.packagePurchase.findFirst({
        where: { userId },
        orderBy: { purchasedAt: 'asc' },
        select: { purchasedAt: true },
      }),
      prisma.rewardClaim.findFirst({
        where: { userId },
        orderBy: { claimedAt: 'asc' },
        select: { claimedAt: true },
      }),
    ]);

    if (!user) return null;

    // Sort so SELECTED_USERS rules take priority over global rules
    const ordered = [
      ...activeRules.filter((r) => r.targetScope === 'SELECTED_USERS'),
      ...activeRules.filter((r) => r.targetScope !== 'SELECTED_USERS'),
    ];

    const matchingRule = ordered.find((r) => {
      if (r.targetScope === 'SELECTED_USERS') {
        return r.selectedUserIds.includes(userId);
      }
      if (r.targetScope === 'ALL_BOTH') return true;
      const ruleCreatedMs = new Date(r.createdAt).getTime();
      const userCreatedMs = new Date(user.createdAt).getTime();
      if (r.targetScope === 'ALL_EXISTING') return userCreatedMs <= ruleCreatedMs;
      if (r.targetScope === 'ALL_NEW') return userCreatedMs > ruleCreatedMs;
      return false;
    });

    if (!matchingRule) return null;

    const anchorDate = earliestPurchase?.purchasedAt || earliestClaim?.claimedAt || user.createdAt;
    const daysElapsed = Math.max(
      0,
      Math.floor((Date.now() - new Date(anchorDate).getTime()) / (24 * 60 * 60 * 1000))
    );
    const daysRemaining = Math.max(0, matchingRule.afterDays - daysElapsed);

    // Check referral recovery task if enabled
    let taskCompleted = false;
    let taskProgress: EvaluatedRewardRule['taskProgress'] = null;

    if (matchingRule.taskEnabled) {
      const minCents = Math.round(matchingRule.taskMinPackageUSD * 100);
      const referrals = await prisma.user.findMany({
        where: { referredById: userId },
        select: {
          id: true,
          packagePurchases: {
            select: { priceCentsPaid: true, package: { select: { priceCents: true } } },
          },
        },
      });
      const qualifyingCount = referrals.filter((ref) =>
        (ref.packagePurchases || []).some(
          (p) => Math.max(p.priceCentsPaid || 0, p.package?.priceCents || 0) >= minCents
        )
      ).length;

      taskCompleted = qualifyingCount >= matchingRule.taskRequiredReferrals;
      taskProgress = {
        enabled: true,
        completed: qualifyingCount,
        required: matchingRule.taskRequiredReferrals,
        minPackageUSD: matchingRule.taskMinPackageUSD,
        message: matchingRule.taskMessage,
      };
    }

    const isReduced = daysElapsed >= matchingRule.afterDays && !taskCompleted;

    return {
      rule: matchingRule,
      daysElapsed,
      daysRemaining,
      isReduced,
      taskCompleted,
      taskProgress,
    };
  }

  static applyDecayRuleToVideoCents(
    evaluated: EvaluatedRewardRule | null,
    videoId: string,
    activePackagePriceCents: number,
    normalCents: number
  ): number {
    if (!evaluated || !evaluated.isReduced || activePackagePriceCents <= 0) {
      return normalCents;
    }
    const { rule } = evaluated;
    if (rule.mode === 'PER_VIDEO_PERCENT') {
      const raw = rule.perVideoPercents?.[videoId];
      if (raw !== undefined && raw !== null && Number.isFinite(Number(raw))) {
        const pct = Math.max(0, Number(raw));
        return pct === 0 ? 0 : Math.max(1, Math.round((activePackagePriceCents * pct) / 100));
      }
      // Fallback to flatPackagePercent if specified
      if (rule.flatPackagePercent > 0) {
        return Math.max(1, Math.round((activePackagePriceCents * rule.flatPackagePercent) / 100));
      }
      return normalCents;
    }
    const pct = Math.max(0, Number(rule.flatPackagePercent) || 0);
    return pct === 0 ? 0 : Math.max(1, Math.round((activePackagePriceCents * pct) / 100));
  }

  /* =========================================================================
     3. OPTIONAL PACKAGE DOWNGRADE RECOVERY TASK (Own Code OR Random Task Code)
     ========================================================================= */
  static async getAllDowngradeTasksMap(): Promise<Record<string, DowngradeRecoveryTask>> {
    const row = await prisma.systemSetting.findUnique({ where: { key: DOWNGRADE_RECOVERY_TASKS_KEY } });
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private static async saveAllDowngradeTasksMap(map: Record<string, DowngradeRecoveryTask>) {
    await prisma.systemSetting.upsert({
      where: { key: DOWNGRADE_RECOVERY_TASKS_KEY },
      update: { value: JSON.stringify(map), updatedAt: new Date() },
      create: {
        key: DOWNGRADE_RECOVERY_TASKS_KEY,
        value: JSON.stringify(map),
        description: 'Active and completed package downgrade recovery tasks per user',
      },
    });
  }

  private static async getTaskSignupsMap(): Promise<Record<string, { taskId: string; code: string; createdAt: string }>> {
    const row = await prisma.systemSetting.findUnique({ where: { key: DOWNGRADE_TASK_SIGNUPS_KEY } });
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static async recordTaskCodeSignup(newUserId: string, taskId: string, code: string) {
    const map = await this.getTaskSignupsMap();
    map[newUserId] = { taskId, code: code.toUpperCase(), createdAt: new Date().toISOString() };
    await prisma.systemSetting.upsert({
      where: { key: DOWNGRADE_TASK_SIGNUPS_KEY },
      update: { value: JSON.stringify(map), updatedAt: new Date() },
      create: {
        key: DOWNGRADE_TASK_SIGNUPS_KEY,
        value: JSON.stringify(map),
        description: 'Tracks users registered via auto-generated downgrade task referral codes',
      },
    });
  }

  static async resolveTaskReferralCode(rawCode: string): Promise<{ taskOwnerId: string; taskId: string; code: string } | null> {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return null;
    const map = await this.getAllDowngradeTasksMap();
    for (const task of Object.values(map)) {
      if (
        task &&
        task.status === 'ACTIVE' &&
        task.codeMode === 'TASK_CODE' &&
        String(task.taskReferralCode || '').toUpperCase() === code
      ) {
        return { taskOwnerId: task.userId, taskId: task.id, code };
      }
    }
    return null;
  }

  static async createDowngradeRecoveryTask(params: {
    adminId: string;
    userId: string;
    userOwnReferralCode: string;
    restorePackage: { id: string; name: string; priceCents: number };
    downgradedToPackage: { id: string; name: string };
    codeMode: 'OWN_CODE' | 'TASK_CODE';
    requiredPackages: Array<{ packageId: string; count: number }>;
    customMessage?: string;
  }): Promise<DowngradeRecoveryTask> {
    const pkgIds = Array.from(new Set(params.requiredPackages.map((r) => r.packageId).filter(Boolean)));
    const dbPkgs = await prisma.package.findMany({
      where: { id: { in: pkgIds } },
      select: { id: true, name: true, priceCents: true },
    });
    const pkgMap = new Map(dbPkgs.map((p) => [p.id, p]));

    const cleanReqs: DowngradeRequiredPackage[] = [];
    for (const req of params.requiredPackages) {
      const p = pkgMap.get(req.packageId);
      const count = Math.max(1, Math.floor(Number(req.count || 1)));
      if (p) {
        cleanReqs.push({
          packageId: p.id,
          packageName: p.name,
          priceCents: p.priceCents,
          count,
        });
      }
    }

    if (cleanReqs.length === 0) {
      throw { statusCode: 400, code: 'INVALID_TASK', message: 'Please select at least one required package for the recovery task.' };
    }

    const codeMode: 'OWN_CODE' | 'TASK_CODE' = params.codeMode === 'TASK_CODE' ? 'TASK_CODE' : 'OWN_CODE';
    const taskReferralCode =
      codeMode === 'TASK_CODE'
        ? `TASK-${crypto.randomInt(100000, 999999)}`
        : params.userOwnReferralCode;

    const reqSummary = cleanReqs
      .map((r) => `${r.count} × ${r.packageName} ($${(r.priceCents / 100).toFixed(0)})`)
      .join(' + ');

    const task: DowngradeRecoveryTask = {
      id: `dtask-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      userId: params.userId,
      restorePackageId: params.restorePackage.id,
      restorePackageName: params.restorePackage.name,
      restorePriceCents: params.restorePackage.priceCents,
      downgradedToPackageId: params.downgradedToPackage.id,
      downgradedToPackageName: params.downgradedToPackage.name,
      codeMode,
      taskReferralCode,
      requiredPackages: cleanReqs,
      status: 'ACTIVE',
      customMessage:
        params.customMessage?.trim() ||
        `To restore your ${params.restorePackage.name} plan automatically, invite new users using your ${
          codeMode === 'TASK_CODE' ? 'assigned task referral link' : 'referral link'
        } to purchase: ${reqSummary}.`,
      createdByAdminId: params.adminId,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };

    const map = await this.getAllDowngradeTasksMap();
    map[params.userId] = task;
    await this.saveAllDowngradeTasksMap(map);

    return task;
  }

  static async cancelDowngradeRecoveryTask(userId: string) {
    const map = await this.getAllDowngradeTasksMap();
    if (map[userId] && map[userId].status === 'ACTIVE') {
      map[userId].status = 'CANCELLED';
      await this.saveAllDowngradeTasksMap(map);
    }
  }

  static async getDowngradeRecoveryTaskStatus(userId: string) {
    const map = await this.getAllDowngradeTasksMap();
    const task = map[userId];
    if (!task || task.status !== 'ACTIVE') return null;

    const taskCreatedAt = new Date(task.createdAt);
    const signupsMap = task.codeMode === 'TASK_CODE' ? await this.getTaskSignupsMap() : {};

    // Fetch all referrals of this user who signed up AFTER the downgrade task was created
    const referrals = await prisma.user.findMany({
      where: {
        referredById: userId,
        createdAt: { gte: taskCreatedAt },
      },
      select: {
        id: true,
        packagePurchases: {
          where: { status: { in: ['ACTIVE', 'UPGRADED', 'DOWNGRADED'] } },
          include: { package: { select: { id: true, priceCents: true } } },
        },
      },
    });

    const eligibleReferrals = referrals.filter((u) => {
      if (task.codeMode === 'TASK_CODE') {
        const rec = signupsMap[u.id];
        return Boolean(rec && rec.taskId === task.id);
      }
      return true;
    });

    // Highest purchased package price per qualifying referral
    const pool = eligibleReferrals
      .map((u) => {
        let maxCents = 0;
        for (const p of u.packagePurchases || []) {
          const c = Math.max(Number(p.priceCentsPaid || 0), Number(p.package?.priceCents || 0));
          if (c > maxCents) maxCents = c;
        }
        return maxCents;
      })
      .filter((c) => c > 0)
      .sort((a, b) => b - a);

    // Strict greedy highest-price-first matching so 2 x $50 NEVER satisfies $50 + $500!
    const sortedReqs = [...task.requiredPackages].sort((a, b) => b.priceCents - a.priceCents);
    const used = new Array(pool.length).fill(false);

    const slots = sortedReqs
      .map((req) => {
        let matched = 0;
        for (let i = 0; i < pool.length && matched < req.count; i++) {
          if (!used[i] && pool[i] >= req.priceCents) {
            used[i] = true;
            matched++;
          }
        }
        return {
          packageId: req.packageId,
          packageName: req.packageName,
          priceCents: req.priceCents,
          required: req.count,
          completed: matched,
          met: matched >= req.count,
        };
      })
      .sort((a, b) => a.priceCents - b.priceCents);

    return {
      ...task,
      slots,
      allMet: slots.length > 0 && slots.every((s) => s.met),
    };
  }

  static async checkAndCompleteDowngradeRecoveryTask(buyerUserId: string) {
    const buyer = await prisma.user.findUnique({
      where: { id: buyerUserId },
      select: { id: true, referredById: true },
    });
    if (!buyer?.referredById) return null;

    const sponsorId = buyer.referredById;
    const status = await this.getDowngradeRecoveryTaskStatus(sponsorId);
    if (!status || !status.allMet) return null;

    // Auto-restore the sponsor's original package!
    const [restorePkg, allPkgs] = await Promise.all([
      prisma.package.findUnique({ where: { id: status.restorePackageId } }),
      prisma.package.findMany({ orderBy: [{ priceCents: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    if (!restorePkg) return null;

    const { AccountLevelService } = await import('./accountLevel.service.js');
    const targetLevel = AccountLevelService.mapPackageToLevel(restorePkg.name, allPkgs);

    await prisma.$transaction(async (tx) => {
      await tx.packagePurchase.updateMany({
        where: { userId: sponsorId, status: 'ACTIVE' },
        data: { status: 'UPGRADED' },
      });
      const priorCount = await tx.packagePurchase.count({ where: { userId: sponsorId } });
      const restored = await tx.packagePurchase.create({
        data: {
          userId: sponsorId,
          packageId: restorePkg.id,
          packageName: restorePkg.name,
          priceCentsPaid: restorePkg.priceCents,
          paidFromAdminCreditCents: restorePkg.priceCents,
          paidFromOwnFundsCents: 0,
          purchaseNumber: priorCount + 1,
          currency: 'USD',
          videoLimitGranted: restorePkg.videoLimit,
          status: 'ACTIVE',
          expiresAt: null,
        },
      });
      await tx.user.update({
        where: { id: sponsorId },
        data: { accountLevel: targetLevel },
      });
      await tx.auditLog.create({
        data: {
          userId: sponsorId,
          action: 'AUTO_RESTORE_DOWNGRADED_PACKAGE',
          resourceType: 'PackagePurchase',
          resourceId: restored.id,
          details: JSON.stringify({
            taskId: status.id,
            restoredPackageId: restorePkg.id,
            restoredPackageName: restorePkg.name,
            triggeredByBuyerId: buyerUserId,
            targetLevel,
          }),
        },
      });
    });

    // Mark task COMPLETED
    const map = await this.getAllDowngradeTasksMap();
    if (map[sponsorId]) {
      map[sponsorId].status = 'COMPLETED';
      map[sponsorId].completedAt = new Date().toISOString();
      await this.saveAllDowngradeTasksMap(map);
    }

    await NotificationService.send({
      userId: sponsorId,
      eventKey: 'rewardCredited',
      title: `🎉 ${restorePkg.name} Plan Automatically Restored!`,
      message: `Congratulations! You completed your Package Recovery Task and your ${restorePkg.name} plan is now live again automatically.`,
      type: 'SUCCESS',
    }).catch(() => {});

    return { restoredPackageName: restorePkg.name, sponsorId };
  }
}
