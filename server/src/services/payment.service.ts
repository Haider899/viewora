import prisma from '../lib/prisma.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { AccountLevelService } from './accountLevel.service.js';
import { PackageService } from './package.service.js';
import { AccountType, Currency, DepositStatus, EntryType, LedgerTransactionType } from '../types/index.js';

// Item #18: Fixed default exchange rates (checked on Google, 2 December 2026) — Super Admin editable!
export const SUPPORTED_CHANNEL_CURRENCIES: Record<string, { label: string; country: string; defaultRate: number }> = {
  USD: { label: 'USD — US Dollar', country: 'USD', defaultRate: 1 },
  PKR: { label: 'PKR — Pakistani Rupee', country: 'Pakistan', defaultRate: 278 },
  INR: { label: 'INR — Indian Rupee', country: 'India', defaultRate: 92.91 },
  BDT: { label: 'BDT — Bangladeshi Taka', country: 'Bangladesh', defaultRate: 124.9 },
  SAR: { label: 'SAR — Saudi Riyal', country: 'Saudi Arabia', defaultRate: 3.75 },
  AED: { label: 'AED — UAE Dirham', country: 'UAE', defaultRate: 3.6725 },
  QAR: { label: 'QAR — Qatari Riyal', country: 'Qatar', defaultRate: 3.64 },
  OMR: { label: 'OMR — Omani Rial', country: 'Oman', defaultRate: 0.3845 },
  BHD: { label: 'BHD — Bahraini Dinar', country: 'Bahrain', defaultRate: 0.377 },
  KWD: { label: 'KWD — Kuwaiti Dinar', country: 'Kuwait', defaultRate: 0.311 },
};

export interface PaymentChannelMeta {
  iconUrl?: string;
  countryName?: string;
  countryGroup?: string;
  accountFieldLabel?: string;
}

export interface DepositTargetPackageInfo {
  packageId: string;
  packageName: string;
  isUpgrade: boolean;
  requiredAmountCents: number;
  activated?: boolean;
}

const CURRENCY_RATES_KEY = 'CURRENCY_EXCHANGE_RATES';
const CHANNEL_META_KEY = 'PAYMENT_CHANNEL_META';
const DEPOSIT_TARGET_PACKAGES_KEY = 'DEPOSIT_TARGET_PACKAGES';

export class PaymentService {
  static async getCurrencyRates(): Promise<Record<string, number>> {
    const defaults: Record<string, number> = {};
    for (const [code, info] of Object.entries(SUPPORTED_CHANNEL_CURRENCIES)) {
      defaults[code] = info.defaultRate;
    }
    const row = await prisma.systemSetting.findUnique({ where: { key: CURRENCY_RATES_KEY } });
    if (!row) return defaults;
    try {
      const parsed = JSON.parse(row.value);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          const code = k.toUpperCase();
          const num = Number(v);
          if (code in defaults && Number.isFinite(num) && num > 0) {
            defaults[code] = code === 'USD' ? 1 : num;
          }
        }
      }
    } catch {}
    return defaults;
  }

  static async updateCurrencyRates(adminId: string, incoming: Record<string, number>) {
    const current = await this.getCurrencyRates();
    const updated: Record<string, number> = { ...current };
    for (const [k, v] of Object.entries(incoming || {})) {
      const code = k.toUpperCase();
      const num = Number(v);
      if (code in SUPPORTED_CHANNEL_CURRENCIES && Number.isFinite(num) && num > 0) {
        updated[code] = code === 'USD' ? 1 : num;
      }
    }

    await prisma.systemSetting.upsert({
      where: { key: CURRENCY_RATES_KEY },
      update: { value: JSON.stringify(updated), updatedAt: new Date() },
      create: {
        key: CURRENCY_RATES_KEY,
        value: JSON.stringify(updated),
        description: 'Fixed exchange rates per 1 USD managed by Super Admin',
      },
    });

    // Keep all existing channels using each currency synced with the updated fixed rate
    for (const [curCode, rateVal] of Object.entries(updated)) {
      if (curCode === 'USD') continue;
      await prisma.paymentMethod.updateMany({
        where: { currency: curCode, NOT: { code: { startsWith: '__DELETED__' } } },
        data: { exchangeRate: rateVal },
      }).catch(() => {});
    }

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_CURRENCY_RATES',
        resourceType: 'SystemSetting',
        resourceId: CURRENCY_RATES_KEY,
        details: JSON.stringify(updated),
      },
    }).catch(() => {});

    return updated;
  }

  static async getChannelMetaMap(): Promise<Record<string, PaymentChannelMeta>> {
    const row = await prisma.systemSetting.findUnique({ where: { key: CHANNEL_META_KEY } });
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static async saveChannelMeta(channelId: string, meta: PaymentChannelMeta) {
    const all = await this.getChannelMetaMap();
    all[channelId] = {
      ...(all[channelId] || {}),
      ...meta,
    };
    await prisma.systemSetting.upsert({
      where: { key: CHANNEL_META_KEY },
      update: { value: JSON.stringify(all), updatedAt: new Date() },
      create: {
        key: CHANNEL_META_KEY,
        value: JSON.stringify(all),
        description: 'Per-channel icon, country group, and account field label metadata',
      },
    });
    return all[channelId];
  }

  static async getDepositTargetPackagesMap(): Promise<Record<string, DepositTargetPackageInfo>> {
    const row = await prisma.systemSetting.findUnique({ where: { key: DEPOSIT_TARGET_PACKAGES_KEY } });
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static async setDepositTargetPackage(depositId: string, info: DepositTargetPackageInfo | null) {
    const all = await this.getDepositTargetPackagesMap();
    if (info === null) {
      delete all[depositId];
    } else {
      all[depositId] = info;
    }
    await prisma.systemSetting.upsert({
      where: { key: DEPOSIT_TARGET_PACKAGES_KEY },
      update: { value: JSON.stringify(all), updatedAt: new Date() },
      create: {
        key: DEPOSIT_TARGET_PACKAGES_KEY,
        value: JSON.stringify(all),
        description: 'Links one-flow package deposit requests to their target package for automatic activation on approval',
      },
    });
  }

  static enrichChannel<T extends { id: string; code: string; name: string; currency?: string | null; exchangeRate?: number | null }>(
    m: T,
    metaMap: Record<string, PaymentChannelMeta>,
    ratesMap: Record<string, number>
  ) {
    const cur = (m.currency || 'USD').toUpperCase();
    const curInfo = SUPPORTED_CHANNEL_CURRENCIES[cur];
    const saved = metaMap[m.id] || {};
    const hay = `${m.code || ''} ${m.name || ''}`.toLowerCase();
    const isCrypto = hay.includes('usdt') || hay.includes('trc') || hay.includes('crypto');

    const countryName =
      saved.countryName?.trim() ||
      (cur === 'USD' ? 'USD' : curInfo?.country || cur);
    const countryGroup =
      saved.countryGroup?.trim() ||
      (cur === 'USD'
        ? isCrypto
          ? 'USD — USDT (TRC-20)'
          : 'USD — International Accounts'
        : cur === 'PKR'
        ? 'Pakistan — Pakistani Accounts'
        : `${countryName} — ${countryName} Accounts`);
    const accountFieldLabel =
      saved.accountFieldLabel?.trim() ||
      (isCrypto ? 'Wallet Address' : 'Account Number / IBAN');
    const resolvedRate =
      cur === 'USD'
        ? 1
        : Number(m.exchangeRate) > 0
        ? Number(m.exchangeRate)
        : ratesMap[cur] || curInfo?.defaultRate || 1;

    return {
      ...m,
      currency: cur,
      exchangeRate: resolvedRate,
      iconUrl: saved.iconUrl || '',
      countryName,
      countryGroup,
      accountFieldLabel,
    };
  }

  static async getActivePaymentMethods() {
    const [methods, metaMap, ratesMap] = await Promise.all([
      prisma.paymentMethod.findMany({
        where: {
          isActive: true,
          NOT: { code: { startsWith: '__DELETED__' } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.getChannelMetaMap(),
      this.getCurrencyRates(),
    ]);
    return methods.map((m) => this.enrichChannel(m, metaMap, ratesMap));
  }

  static async submitDepositRequest(userId: string, data: {
    paymentMethodId: string;
    amountCents: number;
    currency: string;
    transactionRef: string;
    senderPhone?: string;
    senderName?: string;
    proofImageUrl?: string;
    targetPackageId?: string | null;
  }) {
    const paymentMethod = await prisma.paymentMethod.findUnique({
      where: { id: data.paymentMethodId },
    });

    if (!paymentMethod || !paymentMethod.isActive || paymentMethod.code.startsWith('__DELETED__')) {
      throw { statusCode: 400, code: 'INVALID_PAYMENT_METHOD', message: 'Selected payment channel is invalid or inactive.' };
    }

    // Item #14: One-flow package purchase deposit — validate exact package/upgrade price!
    let targetPkgMeta: DepositTargetPackageInfo | null = null;
    if (data.targetPackageId) {
      const targetPkg = await prisma.package.findUnique({ where: { id: data.targetPackageId } });
      if (!targetPkg || !targetPkg.isActive) {
        throw { statusCode: 400, code: 'PACKAGE_UNAVAILABLE', message: 'Selected package is unavailable.' };
      }
      const activePurchase = await prisma.packagePurchase.findFirst({
        where: { userId, status: 'ACTIVE' },
        orderBy: { purchasedAt: 'desc' },
        include: { package: true },
      });
      const currentValueCents = activePurchase?.package?.priceCents ?? activePurchase?.priceCentsPaid ?? 0;
      const isUpgrade = Boolean(activePurchase && targetPkg.priceCents > currentValueCents);
      if (activePurchase && targetPkg.priceCents <= currentValueCents) {
        throw {
          statusCode: 400,
          code: 'ALREADY_ON_TIER_OR_HIGHER',
          message: `You already hold ${activePurchase.packageName}. Select a higher tier to upgrade.`,
        };
      }
      const requiredAmountCents = isUpgrade
        ? Math.max(0, targetPkg.priceCents - currentValueCents)
        : targetPkg.priceCents;

      if (data.amountCents !== requiredAmountCents) {
        throw {
          statusCode: 400,
          code: 'PACKAGE_AMOUNT_MISMATCH',
          message: `Deposit amount must match the exact ${isUpgrade ? 'upgrade difference' : 'package price'} ($${(requiredAmountCents / 100).toFixed(2)} USD).`,
        };
      }
      targetPkgMeta = {
        packageId: targetPkg.id,
        packageName: targetPkg.name,
        isUpgrade,
        requiredAmountCents,
      };
    }

    if (!targetPkgMeta && (data.amountCents < paymentMethod.minAmountCents || data.amountCents > paymentMethod.maxAmountCents)) {
      throw {
        statusCode: 400,
        code: 'AMOUNT_OUT_OF_BOUNDS',
        message: `Deposit amount must be between $${(paymentMethod.minAmountCents / 100).toFixed(2)} and $${(paymentMethod.maxAmountCents / 100).toFixed(2)} USD.`,
      };
    }

    const rawRef = (data.transactionRef || '').trim();
    // Item #47e: Transaction reference is optional on deposit submission; if provided, still enforce uniqueness!
    const cleanRef =
      rawRef.length > 0
        ? rawRef
        : `AUTO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    // Payment proof screenshot is required for every new deposit submission
    if (!data.proofImageUrl || !data.proofImageUrl.trim()) {
      throw {
        statusCode: 400,
        code: 'PROOF_REQUIRED',
        message: 'A payment receipt screenshot / slip is required to submit a deposit.',
      };
    }

    // Strict duplicate transaction reference prevention whenever a reference was provided
    if (rawRef.length > 0) {
      const existingRef = await prisma.depositRequest.findFirst({
        where: { transactionRef: cleanRef },
      });

      if (existingRef) {
        throw {
          statusCode: 400,
          code: 'DUPLICATE_REFERENCE',
          message: 'This transaction reference or hash has already been submitted. Duplicate references are not accepted.',
        };
      }
    }

    const created = await prisma.depositRequest.create({
      data: {
        userId,
        paymentMethodId: paymentMethod.id,
        amountCents: data.amountCents,
        currency: 'USD',
        transactionRef: cleanRef,
        senderPhone: data.senderPhone || null,
        senderName: data.senderName || null,
        proofImageUrl: data.proofImageUrl || null,
        status: DepositStatus.PENDING,
      },
      include: { paymentMethod: true },
    });

    if (targetPkgMeta) {
      await this.setDepositTargetPackage(created.id, targetPkgMeta);
    }

    await NotificationService.send({
      userId,
      eventKey: 'depositSubmitted',
      title: targetPkgMeta
        ? `Deposit Submitted for ${targetPkgMeta.packageName} Plan`
        : 'Deposit Request Submitted',
      message: targetPkgMeta
        ? `Your $${(data.amountCents / 100).toFixed(2)} USD deposit via ${paymentMethod.name} is Pending Review. Your ${targetPkgMeta.packageName} plan will activate automatically upon approval.`
        : `Your $${(data.amountCents / 100).toFixed(2)} USD deposit via ${paymentMethod.name} (Ref: ${cleanRef}) is Pending / Under Review.`,
      type: 'INFO',
    });

    return {
      ...created,
      targetPackage: targetPkgMeta,
    };
  }

  static async getUserDeposits(userId: string) {
    const [deposits, targetMap] = await Promise.all([
      prisma.depositRequest.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: { paymentMethod: true },
      }),
      this.getDepositTargetPackagesMap(),
    ]);
    return deposits.map((d) => ({
      ...d,
      targetPackage: targetMap[d.id] || null,
    }));
  }

  // Finance / Super Admin Verification
  static async getDepositsForReview(status: string = DepositStatus.PENDING) {
    const [deposits, targetMap] = await Promise.all([
      prisma.depositRequest.findMany({
        where: status === 'ALL' ? {} : { status },
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, memberCode: true, email: true, fullName: true, status: true } },
          paymentMethod: true,
        },
      }),
      this.getDepositTargetPackagesMap(),
    ]);
    return deposits.map((d) => ({
      ...d,
      targetPackage: targetMap[d.id] || null,
    }));
  }

  static async reviewDeposit(
    adminId: string,
    depositId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string
  ) {
    const deposit = await prisma.depositRequest.findUnique({
      where: { id: depositId },
      include: { paymentMethod: true },
    });

    if (!deposit) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Deposit request not found.' };
    }

    if (deposit.status !== DepositStatus.PENDING) {
      throw { statusCode: 400, code: 'ALREADY_REVIEWED', message: `Deposit request is already ${deposit.status}.` };
    }

    if (action === 'REJECT') {
      if (!rejectionReason || rejectionReason.trim().length < 3) {
        throw { statusCode: 400, code: 'REASON_REQUIRED', message: 'A descriptive rejection reason is required.' };
      }

      const cleanReason = rejectionReason.trim();
      const updated = await prisma.depositRequest.update({
        where: { id: depositId },
        data: {
          status: DepositStatus.REJECTED,
          rejectionReason: cleanReason,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });

      await NotificationService.send({
        userId: deposit.userId,
        eventKey: 'depositRejected',
        title: 'Deposit Request Rejected',
        message: `Your $${(deposit.amountCents / 100).toFixed(2)} USD deposit (Ref: ${deposit.transactionRef}) was declined. Reason: ${cleanReason}`,
        type: 'DANGER',
      });

      await prisma.auditLog.create({
        data: {
          userId: adminId,
          action: 'DEPOSIT_REJECTED',
          resourceType: 'DepositRequest',
          resourceId: deposit.id,
          details: JSON.stringify({
            userId: deposit.userId,
            amountCents: deposit.amountCents,
            currency: 'USD',
            rejectionReason: cleanReason,
          }),
        },
      });

      return updated;
    }

    // ACTION === 'APPROVE': Execute double-entry ledger credit to user's USD Main Account
    const result = await prisma.$transaction(async (tx) => {
      const userAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.USER_AVAILABLE,
        Currency.USD,
        deposit.userId
      );

      const systemCashAccount = await LedgerService.getOrCreateAccount(
        tx,
        AccountType.SYSTEM_CASH_CRYPTO,
        Currency.USD,
        null
      );

      const ref = `DEP-${deposit.id.slice(0, 8)}-${Date.now()}`;

      const ledgerTx = await LedgerService.postTransaction(
        {
          reference: ref,
          transactionType: LedgerTransactionType.DEPOSIT,
          currency: Currency.USD,
          description: `Verified USD deposit via ${deposit.paymentMethod.name} (Ref: ${deposit.transactionRef})`,
          postedById: adminId,
          entries: [
            {
              accountId: systemCashAccount.id,
              entryType: EntryType.DEBIT,
              amountCents: deposit.amountCents,
            },
            {
              accountId: userAccount.id,
              entryType: EntryType.CREDIT,
              amountCents: deposit.amountCents,
            },
          ],
        },
        tx
      );

      const updatedDeposit = await tx.depositRequest.update({
        where: { id: depositId },
        data: {
          status: DepositStatus.APPROVED,
          reviewedById: adminId,
          reviewedAt: new Date(),
          ledgerTxId: ledgerTx.id,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'DEPOSIT_APPROVED',
          resourceType: 'DepositRequest',
          resourceId: deposit.id,
          details: JSON.stringify({
            targetUserId: deposit.userId,
            amountCents: deposit.amountCents,
            currency: 'USD',
            ref,
          }),
        },
      });

      return updatedDeposit;
    });

    // Item #14: If this deposit was created via one-flow package checkout, automatically activate the package NOW!
    let autoActivatedPackage: any = null;
    const targetMap = await this.getDepositTargetPackagesMap();
    const targetPkg = targetMap[depositId];
    if (targetPkg && targetPkg.packageId && !targetPkg.activated) {
      try {
        autoActivatedPackage = await PackageService.purchasePackageWithWallet(
          deposit.userId,
          targetPkg.packageId,
          'COMBINED'
        );
        await this.setDepositTargetPackage(depositId, { ...targetPkg, activated: true });
      } catch (err) {
        console.error('[One-Flow Package Auto-Activate] Fallback to Credit Balance:', err);
      }
    }

    await NotificationService.send({
      userId: deposit.userId,
      eventKey: 'depositApproved',
      title: autoActivatedPackage
        ? `Deposit Approved & ${targetPkg?.packageName} Plan Activated!`
        : 'Subscription Deposit Approved',
      message: autoActivatedPackage
        ? `Your $${(deposit.amountCents / 100).toFixed(2)} USD deposit has been approved and your ${targetPkg?.packageName} lifetime plan is now active!`
        : `Your deposit of $${(deposit.amountCents / 100).toFixed(2)} USD has been verified and is ready to activate or upgrade your lifetime package.`,
      type: 'SUCCESS',
    });

    // Automatically evaluate account level progression after verified deposit
    await AccountLevelService.calculateAndUpdateUserLevel(deposit.userId).catch(() => {});

    return {
      ...result,
      autoActivatedPackage,
    };
  }

  // Admin Payment Channel Management (Create, List, Edit, Delete — Multi-Currency + Icons + Country Groups + Custom Field Labels)
  static async getAllPaymentMethods() {
    const [methods, depositGroups, metaMap, ratesMap] = await Promise.all([
      prisma.paymentMethod.findMany({
        where: {
          NOT: { code: { startsWith: '__DELETED__' } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.depositRequest.groupBy({
        by: ['paymentMethodId', 'status'],
        _count: { id: true },
        _sum: { amountCents: true },
      }),
      this.getChannelMetaMap(),
      this.getCurrencyRates(),
    ]);

    const statsMap = new Map<
      string,
      { totalCount: number; approvedCount: number; pendingCount: number; approvedAmountCents: number; totalAmountCents: number }
    >();
    for (const g of depositGroups) {
      const cur = statsMap.get(g.paymentMethodId) || {
        totalCount: 0,
        approvedCount: 0,
        pendingCount: 0,
        approvedAmountCents: 0,
        totalAmountCents: 0,
      };
      const cnt = g._count.id || 0;
      const amt = g._sum.amountCents || 0;
      cur.totalCount += cnt;
      cur.totalAmountCents += amt;
      if (g.status === DepositStatus.APPROVED) {
        cur.approvedCount += cnt;
        cur.approvedAmountCents += amt;
      } else if (g.status === DepositStatus.PENDING) {
        cur.pendingCount += cnt;
      }
      statsMap.set(g.paymentMethodId, cur);
    }

    return methods.map((m) => ({
      ...this.enrichChannel(m, metaMap, ratesMap),
      depositStats: statsMap.get(m.id) || {
        totalCount: 0,
        approvedCount: 0,
        pendingCount: 0,
        approvedAmountCents: 0,
        totalAmountCents: 0,
      },
    }));
  }

  /** Item #47c: Channel / wallet audit logs showing who added/changed each payment channel and when */
  static async getPaymentMethodLogs(limit = 50) {
    return await prisma.auditLog.findMany({
      where: { resourceType: 'PaymentMethod' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        user: { select: { id: true, fullName: true, email: true, role: true } },
      },
    });
  }

  static async createPaymentMethod(
    adminId: string,
    data: {
      name: string;
      code?: string;
      currency?: string;
      exchangeRate?: number;
      accountTitle?: string;
      accountNumber: string;
      instructions: string;
      minAmountCents?: number;
      maxAmountCents?: number;
      isActive?: boolean;
      qrCodeUrl?: string;
      iconUrl?: string;
      countryName?: string;
      countryGroup?: string;
      accountFieldLabel?: string;
    }
  ) {
    const cur = (data.currency || 'USD').toUpperCase();
    const validCur = SUPPORTED_CHANNEL_CURRENCIES[cur] ? cur : 'USD';
    const liveRates = await this.getCurrencyRates();
    const rate =
      Number.isFinite(Number(data.exchangeRate)) && Number(data.exchangeRate) > 0
        ? Number(data.exchangeRate)
        : liveRates[validCur] || SUPPORTED_CHANNEL_CURRENCIES[validCur].defaultRate;

    const code =
      (data.code || data.name.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()) +
      '_' +
      Date.now().toString().slice(-4);

    const created = await prisma.paymentMethod.create({
      data: {
        code,
        name: data.name.trim(),
        currency: validCur,
        exchangeRate: rate,
        accountTitle: (data.accountTitle || '').trim(),
        accountNumber: data.accountNumber.trim(),
        instructions: data.instructions.trim() || `Send exact equivalent amount in ${validCur} and upload your receipt and reference.`,
        minAmountCents: data.minAmountCents ?? 2000,
        maxAmountCents: data.maxAmountCents ?? 5000000,
        isActive: data.isActive !== undefined ? data.isActive : true,
        qrCodeUrl: data.qrCodeUrl || null,
      },
    });

    await this.saveChannelMeta(created.id, {
      iconUrl: data.iconUrl || '',
      countryName: data.countryName?.trim() || SUPPORTED_CHANNEL_CURRENCIES[validCur].country,
      countryGroup: data.countryGroup?.trim() || '',
      accountFieldLabel: data.accountFieldLabel?.trim() || '',
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'CREATE_PAYMENT_METHOD',
        resourceType: 'PaymentMethod',
        resourceId: created.id,
        details: JSON.stringify({ name: created.name, currency: validCur, exchangeRate: rate, accountNumber: created.accountNumber }),
      },
    });

    const [metaMap, ratesMap] = await Promise.all([this.getChannelMetaMap(), this.getCurrencyRates()]);
    return this.enrichChannel(created, metaMap, ratesMap);
  }

  static async updatePaymentMethod(
    adminId: string,
    id: string,
    data: {
      name?: string;
      currency?: string;
      exchangeRate?: number;
      accountTitle?: string;
      accountNumber?: string;
      instructions?: string;
      minAmountCents?: number;
      maxAmountCents?: number;
      isActive?: boolean;
      qrCodeUrl?: string;
      iconUrl?: string;
      countryName?: string;
      countryGroup?: string;
      accountFieldLabel?: string;
    }
  ) {
    const nextCur = data.currency ? data.currency.toUpperCase() : undefined;
    const validCur = nextCur && SUPPORTED_CHANNEL_CURRENCIES[nextCur] ? nextCur : undefined;
    const nextRate =
      data.exchangeRate !== undefined && Number.isFinite(Number(data.exchangeRate)) && Number(data.exchangeRate) > 0
        ? Number(data.exchangeRate)
        : undefined;

    const updated = await prisma.paymentMethod.update({
      where: { id },
      data: {
        ...(validCur !== undefined && { currency: validCur }),
        ...(nextRate !== undefined && { exchangeRate: nextRate }),
        ...(data.name !== undefined && { name: data.name }),
        ...(data.accountTitle !== undefined && { accountTitle: data.accountTitle }),
        ...(data.accountNumber !== undefined && { accountNumber: data.accountNumber }),
        ...(data.instructions !== undefined && { instructions: data.instructions }),
        ...(data.minAmountCents !== undefined && { minAmountCents: data.minAmountCents }),
        ...(data.maxAmountCents !== undefined && { maxAmountCents: data.maxAmountCents }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.qrCodeUrl !== undefined && { qrCodeUrl: data.qrCodeUrl }),
      },
    });

    if (
      data.iconUrl !== undefined ||
      data.countryName !== undefined ||
      data.countryGroup !== undefined ||
      data.accountFieldLabel !== undefined
    ) {
      await this.saveChannelMeta(id, {
        ...(data.iconUrl !== undefined && { iconUrl: data.iconUrl }),
        ...(data.countryName !== undefined && { countryName: data.countryName.trim() }),
        ...(data.countryGroup !== undefined && { countryGroup: data.countryGroup.trim() }),
        ...(data.accountFieldLabel !== undefined && { accountFieldLabel: data.accountFieldLabel.trim() }),
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_PAYMENT_METHOD',
        resourceType: 'PaymentMethod',
        resourceId: id,
        details: JSON.stringify(data),
      },
    });

    const [metaMap, ratesMap] = await Promise.all([this.getChannelMetaMap(), this.getCurrencyRates()]);
    return this.enrichChannel(updated, metaMap, ratesMap);
  }

  static async deletePaymentMethod(adminId: string, id: string) {
    const existing = await prisma.paymentMethod.findUnique({ where: { id } });
    if (!existing) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Payment channel not found.' };
    }
    const linkedDeposits = await prisma.depositRequest.count({ where: { paymentMethodId: id } });
    if (linkedDeposits > 0) {
      // Item #13: Archive cleanly with __DELETED__ marker so it disappears completely from UI while preserving historical deposit FK integrity
      const archived = await prisma.paymentMethod.update({
        where: { id },
        data: {
          isActive: false,
          code: `__DELETED__${existing.id.slice(0, 8)}_${Date.now()}`,
        },
      });
      await prisma.auditLog.create({
        data: {
          userId: adminId,
          action: 'DELETE_PAYMENT_METHOD',
          resourceType: 'PaymentMethod',
          resourceId: id,
          details: JSON.stringify({ name: existing.name, archivedWithDeposits: linkedDeposits }),
        },
      });
      return archived;
    }

    const deleted = await prisma.paymentMethod.delete({ where: { id } });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'DELETE_PAYMENT_METHOD',
        resourceType: 'PaymentMethod',
        resourceId: id,
        details: JSON.stringify({ name: deleted.name }),
      },
    });
    return deleted;
  }
}
